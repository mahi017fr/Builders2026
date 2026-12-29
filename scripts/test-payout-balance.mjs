/**
 * Unit tests for api/_lib/payout.ts (pure balance + allocation).
 * Run: node scripts/test-payout-balance.mjs
 */
import assert from 'node:assert/strict';
import { allocatePayout, computePayoutBalance } from '../api/_lib/payout.ts';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}
const R = (id, amount, status, createdAt = id) => ({ id, amount, status, createdAt });
const Q = (id, amount, status, extra = {}) => ({ id, amount, status, ...extra });

// 1. Paid request + approved reward (reward not yet marked paid):
//    20 earned - 20 paid request = 0. Nothing withdrawable twice.
check('paid request + approved reward', () => {
  const rewards = [R('r1', 20, 'approved')];
  const requests = [
    Q('q1', 20, 'paid', {
      coveredRewardIds: ['r1'],
      rewardAllocations: [{ rewardId: 'r1', amount: 20 }],
    }),
  ];
  assert.equal(computePayoutBalance(rewards, requests).available, 0);
  assert.equal(allocatePayout(rewards, requests, 10), null);
});

// 2. Paid request + paid reward (admin marked reward paid after):
//    covered paid reward stays in sum, netted by request = 0.
check('paid request + paid reward (linked)', () => {
  const rewards = [R('r1', 20, 'paid')];
  const requests = [
    Q('q1', 20, 'paid', {
      coveredRewardIds: ['r1'],
      rewardAllocations: [{ rewardId: 'r1', amount: 20 }],
    }),
  ];
  const bal = computePayoutBalance(rewards, requests);
  assert.equal(bal.available, 0);
  assert.equal(bal.directPaidExcluded, 0);
});

// 2b. Legacy paid request (no linkage) + paid reward: treated covered.
check('legacy paid request + paid reward', () => {
  const rewards = [R('r1', 20, 'paid'), R('r2', 15, 'approved')];
  const requests = [Q('q1', 20, 'paid')];
  assert.equal(computePayoutBalance(rewards, requests).available, 15);
});

// 3. Direct paid reward, no request: excluded, not withdrawable.
check('direct paid reward excluded', () => {
  const rewards = [R('r1', 20, 'paid'), R('r2', 12, 'approved')];
  const bal = computePayoutBalance(rewards, []);
  assert.equal(bal.available, 12);
  assert.equal(bal.directPaidExcluded, 20);
  assert.deepEqual(allocatePayout(rewards, [], 12), [
    { rewardId: 'r2', amount: 12 },
  ]);
  assert.equal(allocatePayout(rewards, [], 13), null);
});

// 4. Two parallel requests against the same snapshot: the API runs
//    reads+create in one Firestore transaction, so the second request
//    re-reads after the first commits (contention retry). Simulate
//    that sequential re-read: first succeeds, second must fail.
check('two parallel requests cannot overdraw', () => {
  const rewards = [R('r1', 20, 'approved')];
  const first = allocatePayout(rewards, [], 20);
  assert.deepEqual(first, [{ rewardId: 'r1', amount: 20 }]);
  const afterFirst = [
    Q('q1', 20, 'pending', {
      coveredRewardIds: first.map((a) => a.rewardId),
      rewardAllocations: first,
    }),
  ];
  assert.equal(computePayoutBalance(rewards, afterFirst).available, 0);
  assert.equal(allocatePayout(rewards, afterFirst, 10), null);
});

// 5. Oldest-first allocation with partial cover; pending reserves.
check('oldest-first partial allocation', () => {
  const rewards = [R('r2', 30, 'approved', '2026-01-02'), R('r1', 10, 'approved', '2026-01-01')];
  assert.deepEqual(allocatePayout(rewards, [], 25), [
    { rewardId: 'r1', amount: 10 },
    { rewardId: 'r2', amount: 15 },
  ]);
  const pending = [
    Q('q1', 25, 'pending', {
      coveredRewardIds: ['r1', 'r2'],
      rewardAllocations: [
        { rewardId: 'r1', amount: 10 },
        { rewardId: 'r2', amount: 15 },
      ],
    }),
  ];
  assert.equal(computePayoutBalance(rewards, pending).available, 15);
  assert.deepEqual(allocatePayout(rewards, pending, 15), [
    { rewardId: 'r2', amount: 15 },
  ]);
});

// 6. Rejected/cancelled requests and pending rewards do not count.
check('rejected request + pending reward ignored', () => {
  const rewards = [R('r1', 20, 'approved'), R('r2', 50, 'pending')];
  const requests = [Q('q1', 20, 'rejected'), Q('q2', 20, 'cancelled')];
  assert.equal(computePayoutBalance(rewards, requests).available, 20);
});

console.log(`\n${passed} payout-balance tests passed`);
