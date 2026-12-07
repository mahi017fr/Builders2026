import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * GET /api/wallet-balance?address=0x…
 *
 * Read-only: returns the USDC balance on Base for one wallet address.
 * Used by the creator dashboard "My Wallet" card so a direct deposit
 * to the wallet is actually visible (the dashboard previously showed
 * no on-chain balance at all — only Firestore campaign earnings).
 *
 * Calls public Base RPCs (no key) with a JSON-RPC eth_call to the
 * USDC contract's balanceOf(address), trying each endpoint in turn
 * until one answers. If every RPC fails, falls back to the Base
 * Blockscout explorer REST API (tokenbalance, no key). USDC on Base:
 * 0x833589fCD6eDb6E08f4c7C32D4f71b54bd029029, 6 decimals.
 *
 * Response: { address, chain: 'base', chainId: 8453, usdc: "0.10",
 *             raw: "100000" } — usdc is formatted to 2 decimals.
 * Errors: 400 for a malformed address; 502 when the RPC is
 * unreachable or returns a malformed result (never a fake 0).
 */

const ALCHEMY_KEY = process.env.ALCHEMY_API_KEY || '';
const BASE_RPCS = [
  // Authenticated Alchemy endpoint first when a key is configured
  // (free tier) — the public endpoints are rate-limited and were
  // refusing balanceOf calls. Falls back to the public RPCs below.
  ...(ALCHEMY_KEY
    ? [`https://base-mainnet.g.alchemy.com/v2/${ALCHEMY_KEY}`]
    : []),
  'https://mainnet.base.org',
  'https://base.publicnode.com',
  'https://base.llamarpc.com',
  'https://1rpc.io/base',
  'https://base.drpc.org',
];
const USDC_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bd029029';
const CHAIN_ID = 8453;
const BALANCE_OF_SELECTOR = '0x70a08231';

function isAddress(value: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(value);
}

// Format a raw 6-decimal USDC amount to 2 decimals, rounded.
function formatUsdc(raw: bigint): string {
  const whole = raw / 1_000_000n;
  const frac = raw % 1_000_000n;
  let hundredths = Number((frac + 5000n) / 10000n);
  let w = whole;
  if (hundredths === 100) {
    hundredths = 0;
    w = whole + 1n;
  }
  return `${w.toString()}.${hundredths.toString().padStart(2, '0')}`;
}

async function fetchBalanceRaw(address: string): Promise<bigint> {
  const data =
    BALANCE_OF_SELECTOR + address.slice(2).toLowerCase().padStart(64, '0');
  let lastErr: unknown = new Error('No Base RPC endpoint answered');
  // Try each public Base RPC in turn until one returns a valid 32-byte
  // balanceOf result. The public endpoints are rate-limited and flaky,
  // so a single endpoint is not reliable enough.
  for (const rpc of BASE_RPCS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(rpc, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: attempt,
            method: 'eth_call',
            params: [{ to: USDC_BASE, data }, 'latest'],
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) throw new Error(`Base RPC HTTP ${res.status}`);
        const body = (await res.json()) as { result?: unknown; error?: unknown };
        if (body.error) throw new Error('Base RPC error: ' + JSON.stringify(body.error));
        const result = body.result;
        // A real balanceOf always returns 32 bytes (0x + 64 hex chars).
        // An empty/short result means the call did not execute — treat
        // it as an RPC failure, never as a zero balance.
        if (typeof result !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(result)) {
          throw new Error('Base RPC returned a malformed balanceOf result');
        }
        return BigInt(result);
      } catch (e) {
        lastErr = e;
        if (attempt < 2) await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
  }
  // Fallback: Base Blockscout (the chain's official explorer) REST API
  // for the token balance. No key needed. Returns the raw balance as a
  // decimal string, e.g. { status: "1", result: "100000" }.
  try {
    const url =
      'https://base.blockscout.com/api?module=account&action=tokenbalance' +
      `&contractaddress=${USDC_BASE}&address=${address}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Blockscout HTTP ${res.status}`);
    const body = (await res.json()) as { status?: unknown; result?: unknown };
    const result = body.result;
    if (body.status !== '1' || typeof result !== 'string' || !/^\d+$/.test(result)) {
      throw new Error('Blockscout returned a malformed tokenbalance result');
    }
    return BigInt(result);
  } catch (e) {
    lastErr = e;
  }
  throw lastErr;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawAddress = req.query.address;
  const address = Array.isArray(rawAddress) ? rawAddress[0] : rawAddress;
  if (typeof address !== 'string' || !isAddress(address.trim())) {
    return res.status(400).json({ error: 'A valid wallet address is required.' });
  }
  const normalized = address.trim();

  try {
    const raw = await fetchBalanceRaw(normalized);
    return res.status(200).json({
      address: normalized,
      chain: 'base',
      chainId: CHAIN_ID,
      usdc: formatUsdc(raw),
      raw: raw.toString(),
    });
  } catch (err) {
    console.error(
      'wallet-balance error:',
      err instanceof Error ? err.message : err,
    );
    return res
      .status(502)
      .json({ error: 'Could not read the wallet balance. Try again.' });
  }
}
