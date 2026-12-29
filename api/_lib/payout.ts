/**
 * Pure payout-balance computation (no I/O) — used by
 * api/create-payout-request.ts and unit-tested by
 * scripts/test-payout-balance.mjs.
 *
 * Formula:
 *   available = Σ rewards owed or paid (approved + paid)
 *             − Σ payout requests (pending + approved + paid)
 * with one correction so nothing is counted or paid twice:
 *   - A reward paid DIRECTLY (status 'paid', not covered by any paid
 *     request) is excluded from the reward sum — that money already
 *     left without a request, so it must not become withdrawable.
 *   - A reward paid through a request stays in the sum and is netted
 *     by that paid request (20 earned − 20 paid request = 0), whether
 *     the reward is still 'approved' or was later marked 'paid'.
 * Linkage: each new request stores coveredRewardIds +
 * rewardAllocations (oldest approved rewards first, partial cover of
 * the last one allowed), so coverage is explicit.
 * Legacy paid requests without coveredRewardIds: paid rewards are
 * treated as covered up to the total legacy paid-request amount
 * (oldest paid rewards first) — the pre-linkage behaviour where
 * "Mark Paid" flipped the reward after paying the request.
 */

export interface PayoutReward {
  id: string;
  amount: number;
  status: string;
  createdAt?: string | number | null;
}

export interface PayoutAllocation {
  rewardId: string;
  amount: number;
}

export interface PayoutRequestLike {
  id: string;
  amount: number;
  status: string;
  coveredRewardIds?: string[];
  rewardAllocations?: PayoutAllocation[];
  createdAt?: string | number | null;
}

const ACTIVE_REQUEST_STATUSES = ['pending', 'approved', 'paid'];

function byOldest<T extends { createdAt?: string | number | null; id: string }>(
  a: T,
  b: T,
): number {
  const ta = a.createdAt == null ? '' : String(a.createdAt);
  const tb = b.createdAt == null ? '' : String(b.createdAt);
  if (ta !== tb) return ta < tb ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export interface PayoutBalance {
  available: number;
  /** Σ rewards counted in the formula (approved + covered paid). */
  earned: number;
  /** Σ active payout requests (pending + approved + paid). */
  requested: number;
  /** Paid rewards excluded as paid-directly (no covering request). */
  directPaidExcluded: number;
}

export function computePayoutBalance(
  rewards: PayoutReward[],
  requests: PayoutRequestLike[],
): PayoutBalance {
  const active = requests.filter((r) =>
    ACTIVE_REQUEST_STATUSES.includes(r.status),
  );
  const paidRequests = active.filter((r) => r.status === 'paid');
  const requested = active.reduce((s, r) => s + r.amount, 0);

  const coveredByPaid = new Set<string>();
  let legacyPaidTotal = 0;
  for (const req of paidRequests) {
    const ids = (req.coveredRewardIds || []).filter(Boolean);
    const allocIds = (req.rewardAllocations || [])
      .map((a) => a.rewardId)
      .filter(Boolean);
    if (ids.length === 0 && allocIds.length === 0) {
      legacyPaidTotal += req.amount;
    }
    for (const id of [...ids, ...allocIds]) coveredByPaid.add(id);
  }

  const approvedSum = rewards
    .filter((r) => r.status === 'approved')
    .reduce((s, r) => s + r.amount, 0);

  // Paid rewards: covered ones stay in the sum (netted by the paid
  // request). Uncovered ones are direct payments — excluded, except
  // legacy paid requests cover them up to the legacy paid total.
  const paidRewards = rewards
    .filter((r) => r.status === 'paid')
    .sort(byOldest);
  let coveredPaidSum = 0;
  let uncoveredPaidSum = 0;
  for (const r of paidRewards) {
    if (coveredByPaid.has(r.id)) coveredPaidSum += r.amount;
    else uncoveredPaidSum += r.amount;
  }
  const legacyCovered = Math.min(legacyPaidTotal, uncoveredPaidSum);
  const directPaidExcluded = uncoveredPaidSum - legacyCovered;

  const earned = approvedSum + coveredPaidSum + legacyCovered;
  return {
    available: earned - requested,
    earned,
    requested,
    directPaidExcluded,
  };
}

/**
 * Allocate a new request amount to the oldest approved rewards first,
 * skipping amounts already allocated to active requests. Legacy
 * active requests without allocations consume the oldest approved
 * rewards first. Returns null when the amount cannot be covered
 * (insufficient available balance).
 */
export function allocatePayout(
  rewards: PayoutReward[],
  requests: PayoutRequestLike[],
  amount: number,
): PayoutAllocation[] | null {
  const { available } = computePayoutBalance(rewards, requests);
  if (!(amount > 0) || amount > available) return null;

  const allocatedByReward = new Map<string, number>();
  let legacyUnallocated = 0;
  for (const req of requests) {
    if (!ACTIVE_REQUEST_STATUSES.includes(req.status)) continue;
    const allocs = req.rewardAllocations || [];
    if (allocs.length === 0) {
      legacyUnallocated += req.amount;
      continue;
    }
    for (const a of allocs) {
      allocatedByReward.set(
        a.rewardId,
        (allocatedByReward.get(a.rewardId) || 0) + a.amount,
      );
    }
  }

  const approved = rewards
    .filter((r) => r.status === 'approved')
    .sort(byOldest);

  // Legacy requests reserve the oldest approved rewards first.
  const remaining = new Map<string, number>();
  for (const r of approved) {
    let rem = r.amount - (allocatedByReward.get(r.id) || 0);
    if (legacyUnallocated > 0 && rem > 0) {
      const take = Math.min(legacyUnallocated, rem);
      rem -= take;
      legacyUnallocated -= take;
    }
    remaining.set(r.id, Math.max(0, rem));
  }

  const allocations: PayoutAllocation[] = [];
  let need = amount;
  for (const r of approved) {
    if (need <= 0) break;
    const rem = remaining.get(r.id) || 0;
    if (rem <= 0) continue;
    const take = Math.min(rem, need);
    allocations.push({ rewardId: r.id, amount: take });
    need -= take;
  }
  // Amount was within `available` but could not be linked to approved
  // rewards (should not happen given the formula; fail closed).
  if (need > 0) return null;
  return allocations;
}
