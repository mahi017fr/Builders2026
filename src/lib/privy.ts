import type { ConnectedWallet } from '@privy-io/react-auth';

/**
 * Privy (X login) configuration + the token-exchange helper.
 *
 * How X sign-in works here (no Twitter Developer App needed):
 *   1. The creator clicks "Continue with X" -> Privy runs the X OAuth
 *      with Privy's own credentials (dashboard.privy.io, X enabled).
 *   2. Privy returns an access token (a JWT for that creator).
 *   3. The browser sends the token to /api/firebase-token, which verifies
 *      it against Privy's JWKS, reads the creator's verified X identity
 *      from Privy, and mints a Firebase custom token for a stable UID
 *      derived from their Privy DID.
 *   4. The browser signs into Firebase with that custom token, so the
 *      creator gets a normal Firebase session (and their X avatar) that
 *      works with every Firestore rule.
 *
 * The Privy App ID is public (it ships in the client bundle). It is set in
 * Vercel as VITE_PRIVY_APP_ID, and also hardcoded below as a fallback so
 * the X button works even if the env var is not picked up at build time.
 * PRIVY_X_ENABLED is false until then, so the X button stays hidden and
 * the site behaves exactly as before.
 */

export const PRIVY_APP_ID: string =
  (import.meta as any)?.env?.VITE_PRIVY_APP_ID ||
  'cmx7jtk0e00cf0gl22kby48bj';

export const PRIVY_X_ENABLED = PRIVY_APP_ID.length > 0;

/**
 * Is this Firebase user signed in with X via Privy?
 *
 * The X OAuth IS the verification for these creators — they have no real
 * email (the bridge gives them a synthetic {username}@x.privy address
 * that can never receive mail), so the email-verification gates must
 * never apply to them. Only the X login is needed.
 *
 * Detection is synchronous so every gate can use it:
 * - new X users get a DID-derived UID starting with "did_privy_", or
 * - their email is the synthetic {username}@x.privy address.
 * (Linked X users keep their original Google UID + real email, which is
 * already verified, so they pass the normal email check anyway.)
 */
export function isPrivyXUser(
  user: { uid?: string; email?: string | null } | null | undefined
): boolean {
  if (!user) return false;
  if (typeof user.uid === 'string' && user.uid.startsWith('did_privy_')) return true;
  // NOTE: the synthetic {handle}@x.privy email is deliberately NOT
  // trusted here — anyone could email/password sign-up with an
  // @x.privy address and be treated as X-verified. Linked X users
  // keep a real, verified email and pass the normal email check.
  return false;
}

/**
 * The creator's Privy embedded (EVM) wallet, if one exists.
 *
 * Embedded wallets are the wallets Privy creates for the user when they
 * connect X — they have walletClientType 'privy'. External wallets
 * (MetaMask, etc.) are never returned here, so the auto-created wallet
 * is never confused with a wallet the creator connected themselves.
 */
export function findEmbeddedWallet(
  wallets: ConnectedWallet[]
): ConnectedWallet | null {
  return (
    wallets.find(
      (w) => w.type === 'ethereum' && w.walletClientType === 'privy'
    ) || null
  );
}

export interface FirebaseTokenExchange {
  firebaseToken: string;
  uid: string;
  /** Empty for a Google-only Privy user who has not linked X yet. */
  xUsername: string;
  xAvatarUrl: string;
  displayName: string;
  /** True when the Privy user has Google but no X linked (X is mandatory). */
  needsXLink?: boolean;
  /** True when a Google account is linked to this Privy user. */
  googleLinked?: boolean;
  googleEmail?: string;
}

/** Link state of the current Privy user, shared via AuthContext. */
export interface PrivyLinkState {
  needsXLink: boolean;
  googleLinked: boolean;
  googleEmail: string;
  xLinked: boolean;
}

/** Send a verified Privy access token to the bridge and get a Firebase custom token back. */
export async function exchangePrivyTokenForFirebase(
  privyAccessToken: string
): Promise<FirebaseTokenExchange> {
  const res = await fetch('/api/firebase-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ privyAccessToken }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string' && data.error
        ? data.error
        : 'Sign-in failed. Please try again.'
    );
  }
  return data as FirebaseTokenExchange;
}
