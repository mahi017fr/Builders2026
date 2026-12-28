import { useEffect, useRef, useState } from 'react';
import { useCreateWallet, usePrivy, useWallets } from '@privy-io/react-auth';
import { useAuth } from '../../context/AuthContext';
import { exchangePrivyTokenForFirebase, findEmbeddedWallet } from '../../lib/privy';
import { updateOwnCreatorProfile } from '../../services/firestoreService';

/**
 * Keeps a Privy (X) session and the Firebase session in sync, and gives
 * every X creator their auto-created wallet.
 *
 * When a creator returns and Privy already knows them (they signed in
 * with X before), this quietly exchanges their Privy token for a
 * Firebase custom token and signs them into Firebase — so they are
 * logged in on every device without clicking anything, and their
 * Firebase UID (derived from their Privy DID) is the same every time.
 *
 * Auto-wallet (created here, the moment X is connected):
 * - Privy's `createOnLogin` only fires for logins through the Privy
 *   modal, but our X login uses headless `useLoginWithOAuth`, so the
 *   config alone never creates a wallet for our creators. We create
 *   the embedded wallet explicitly with `createWallet()` once the
 *   Privy session exists — silently, with no UI.
 * - The wallet address is then saved to the profile's existing
 *   `walletAddress` field, but ONLY when the profile exists and has no
 *   address yet — never overwriting an address the creator set
 *   themselves. The profile doc only exists once the creator is
 *   approved, so a pending creator's address is saved the moment
 *   approval creates the profile. The wallet itself is ready from the
 *   moment X is connected.
 *
 * All wallet work is silent: a failure here must never block sign-in
 * or show an error — the creator just signs in again / it retries on
 * the next load.
 *
 * Renders nothing. Only mounted when Privy is configured (it calls
 * usePrivy, so it must live under <PrivyProvider>).
 */
export function PrivySessionSync() {
  const { ready, authenticated, getAccessToken, logout: privyLogout } = usePrivy();
  const { wallets, ready: walletsReady } = useWallets();
  const { createWallet } = useCreateWallet();
  const {
    firebaseUser,
    creatorProfile,
    signInWithCustomToken,
    registerPrivyLogout,
    autoSyncBlockedRef,
  } = useAuth();
  const syncingRef = useRef(false);
  const walletCreatingRef = useRef(false);
  const walletSyncedRef = useRef(false);
  const privyLogoutRef = useRef(privyLogout);
  privyLogoutRef.current = privyLogout;
  const authenticatedRef = useRef(authenticated);
  authenticatedRef.current = authenticated;
  // Retries for the wallet-address save below: a failed save used to
  // only reset the ref, but no dependency changed so the effect never
  // re-ran and never retried. Bumping this counter re-runs the effect.
  // Capped at 3 attempts per page load; a fresh load resets it.
  const [walletSyncAttempts, setWalletSyncAttempts] = useState(0);
  // Same for the sign-in bridge: right after X authorization the
  // token can lag a moment; retry instead of waiting for a 2nd click.
  const [bridgeAttempts, setBridgeAttempts] = useState(0);

  // Register Privy logout with AuthContext so signing out clears BOTH
  // the Privy session and the Firebase session instead of immediately
  // re-authenticating via the sync effect below.
  useEffect(() => {
    registerPrivyLogout(async () => {
      if (authenticatedRef.current) {
        await privyLogoutRef.current();
      }
    });
    return () => registerPrivyLogout(null);
  }, [registerPrivyLogout]);

  // Once Privy confirms the session is gone, lift the auto-sync block so
  // a future login bridges normally.
  useEffect(() => {
    if (ready && !authenticated) {
      autoSyncBlockedRef.current = false;
    }
  }, [ready, authenticated, autoSyncBlockedRef]);

  useEffect(() => {
    if (
      !ready ||
      !authenticated ||
      firebaseUser ||
      syncingRef.current ||
      autoSyncBlockedRef.current
    ) {
      return;
    }
    syncingRef.current = true;
    (async () => {
      try {
        const privyToken = await getAccessToken();
        if (!privyToken || autoSyncBlockedRef.current) return;
        const exchange = await exchangePrivyTokenForFirebase(privyToken);
        if (autoSyncBlockedRef.current) return;
        // Pass the verified X identity along so the account doc stores
        // the X handle + X avatar automatically (no manual step).
        await signInWithCustomToken(exchange.firebaseToken, {
          xUsername: exchange.xUsername,
          xAvatarUrl: exchange.xAvatarUrl,
          displayName: exchange.displayName,
        });
      } catch {
        // Silent retry (max 5, 1.5s apart): authorization just
        // completed, so account creation must finish on its own.
        if (bridgeAttempts < 5) {
          window.setTimeout(
            () => setBridgeAttempts((n) => n + 1),
            1500
          );
        }
      } finally {
        syncingRef.current = false;
      }
    })();
  }, [
    ready,
    authenticated,
    firebaseUser,
    getAccessToken,
    signInWithCustomToken,
    autoSyncBlockedRef,
    bridgeAttempts,
  ]);

  // Create the creator's embedded (EVM) wallet, once, right after the
  // Privy session exists. Skipped when one already exists, and silent on
  // failure (retries on the next load via the reset in the catch).
  useEffect(() => {
    if (!ready || !authenticated || !walletsReady || walletCreatingRef.current) return;
    if (findEmbeddedWallet(wallets)) return;
    walletCreatingRef.current = true;
    createWallet().catch(() => {
      walletCreatingRef.current = false;
    });
  }, [ready, authenticated, walletsReady, wallets, createWallet]);

  // Save the embedded wallet address to the profile's walletAddress.
  // Only when the profile exists AND has no address yet. The profile
  // doc only exists once the creator is approved.
  const hasProfile = !!creatorProfile;
  const profileWalletAddress = creatorProfile?.walletAddress || '';
  useEffect(() => {
    if (!firebaseUser || !hasProfile || !walletsReady || walletSyncedRef.current) return;
    if (profileWalletAddress) return;
    if (walletSyncAttempts >= 3) return;
    const embedded = findEmbeddedWallet(wallets);
    if (!embedded) return;
    walletSyncedRef.current = true;
    updateOwnCreatorProfile(firebaseUser.uid, {
      walletAddress: embedded.address,
    }).catch(() => {
      walletSyncedRef.current = false;
      setWalletSyncAttempts((n) => n + 1);
    });
  }, [firebaseUser, hasProfile, profileWalletAddress, walletsReady, wallets, walletSyncAttempts]);

  return null;
}
