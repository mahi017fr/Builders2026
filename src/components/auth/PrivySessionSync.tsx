import { useEffect, useRef } from 'react';
import { usePrivy } from '@privy-io/react-auth';
import { useAuth } from '../../context/AuthContext';
import { exchangePrivyTokenForFirebase } from '../../lib/privy';

/**
 * Keeps a Privy (X) session and the Firebase session in sync.
 *
 * When a creator returns and Privy already knows them (they signed in
 * with X before), this quietly exchanges their Privy token for a
 * Firebase custom token and signs them into Firebase — so they are
 * logged in on every device without clicking anything, and their
 * Firebase UID (derived from their Privy DID) is the same every time.
 *
 * Renders nothing. Only mounted when Privy is configured (it calls
 * usePrivy, so it must live under <PrivyProvider>).
 */
export function PrivySessionSync() {
  const { ready, authenticated, getAccessToken } = usePrivy();
  const { firebaseUser, signInWithCustomToken } = useAuth();
  const syncingRef = useRef(false);

  useEffect(() => {
    if (!ready || !authenticated || firebaseUser || syncingRef.current) return;
    syncingRef.current = true;
    (async () => {
      try {
        const privyToken = await getAccessToken();
        if (!privyToken) return;
        const exchange = await exchangePrivyTokenForFirebase(privyToken);
        // Pass the verified X identity along so the account doc stores
        // the X handle + X avatar automatically (no manual step).
        await signInWithCustomToken(exchange.firebaseToken, {
          xUsername: exchange.xUsername,
          xAvatarUrl: exchange.xAvatarUrl,
          displayName: exchange.displayName,
        });
      } catch {
        // Silent: a failed background sync just means the creator signs
        // in again with the X button. Never show an error for this.
      } finally {
        syncingRef.current = false;
      }
    })();
  }, [ready, authenticated, firebaseUser, getAccessToken, signInWithCustomToken]);

  return null;
}
