import React, { useState } from 'react';
import { useLinkAccount, useLoginWithOAuth, usePrivy } from '@privy-io/react-auth';
import { useAuth } from '../../context/AuthContext';
import { exchangePrivyTokenForFirebase } from '../../lib/privy';
import { Button, useToast } from '../ui/Primitives';

interface PrivyXButtonProps {
  onSuccess?: () => void;
  onClose?: () => void;
  className?: string;
  /** Button label. Defaults to "Continue with X". */
  label?: string;
  /** Called right before the X redirect starts (e.g. to save a form draft). */
  onBeforeRedirect?: () => void;
  /** Render just the bare button (no wrapper, no inline error text) so it
      can sit inside a form field, e.g. as a compact "Connect X" button. */
  compact?: boolean;
}

/**
 * "Continue with X" — sign in with X via Privy (no Twitter Developer
 * App needed; Privy manages the X OAuth).
 *
 * Flow: Privy X login -> Privy access token -> /api/firebase-token
 * (verifies the token, mints a Firebase custom token for the creator's
 * verified X identity) -> Firebase sign-in -> X avatar everywhere.
 *
 * This component is only rendered when Privy is configured (it calls
 * usePrivy, so it must live under <PrivyProvider>).
 */
export function PrivyXButton({
  onSuccess,
  onClose,
  className,
  label,
  onBeforeRedirect,
  compact,
}: PrivyXButtonProps) {
  const { initOAuth } = useLoginWithOAuth();
  const { getAccessToken, ready, authenticated, user: privyUser, logout: privyLogout } = usePrivy();
  const { linkTwitter } = useLinkAccount();
  const { signInWithCustomToken, firebaseUser, autoSyncBlockedRef } = useAuth();
  const { showToast } = useToast();
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleX = async () => {
    setErrorMsg(null);
    setIsBusy(true);
    try {
      // A leftover Privy session after an intentional sign-out is
      // marked blocked: end it and run a fresh X OAuth below so they
      // can pick a different X account. But a session that just came
      // back from X authorization (not blocked) must bridge straight
      // into account creation — no second click.
      let endedLeftoverSession = false;
      if (authenticated && !firebaseUser && autoSyncBlockedRef.current) {
        try { await privyLogout(); } catch { /* fresh OAuth still runs */ }
        endedLeftoverSession = true;
      }
      autoSyncBlockedRef.current = false;
      // Google-only Privy session (X not linked yet): X is mandatory,
      // so link X to this same Privy user instead of bridging again.
      // After the redirect, PrivySessionSync re-exchanges and the
      // bridge links by X username to any existing profile.
      const hasTwitter = (privyUser?.linkedAccounts || []).some(
        (a: any) => a?.type === 'twitter_oauth'
      );
      if (authenticated && !endedLeftoverSession && !hasTwitter) {
        onBeforeRedirect?.();
        { try { localStorage.setItem('akatsuki-oauth-started', '1'); } catch { /* ignore */ } linkTwitter(); };
        return;
      }
      // If Privy already knows this creator (just authorized on X, or
      // a returning user), skip the X redirect and bridge directly.
      if (authenticated && !endedLeftoverSession) {
        const privyToken = await getAccessToken();
        if (!privyToken) throw new Error('Could not get a sign-in token from X. Please try again.');
        const exchange = await exchangePrivyTokenForFirebase(privyToken);
        // Pass the verified X identity along so the account doc stores
        // the X handle + X avatar automatically (no manual step).
        await signInWithCustomToken(exchange.firebaseToken, {
          xUsername: exchange.xUsername,
          xAvatarUrl: exchange.xAvatarUrl,
          displayName: exchange.displayName,
          needsXLink: exchange.needsXLink,
          googleLinked: exchange.googleLinked,
          googleEmail: exchange.googleEmail,
        });
        showToast({ type: 'success', title: 'Signed in to AkatsukiLabs' });
        onSuccess?.();
        onClose?.();
        return;
      }
      // Headless X OAuth: redirects to X, then back to the app. After the
      // redirect, <PrivySessionSync> bridges the Privy session into
      // Firebase automatically, so the creator lands signed in.
      onBeforeRedirect?.();
      try { localStorage.setItem('akatsuki-oauth-started', '1'); } catch { /* ignore */ }
      await initOAuth({ provider: 'twitter' });
      // If the flow completed without a redirect (popup), bridge now.
      const privyToken = await getAccessToken();
      if (privyToken) {
        const exchange = await exchangePrivyTokenForFirebase(privyToken);
        // Pass the verified X identity along so the account doc stores
        // the X handle + X avatar automatically (no manual step).
        await signInWithCustomToken(exchange.firebaseToken, {
          xUsername: exchange.xUsername,
          xAvatarUrl: exchange.xAvatarUrl,
          displayName: exchange.displayName,
          needsXLink: exchange.needsXLink,
          googleLinked: exchange.googleLinked,
          googleEmail: exchange.googleEmail,
        });
        showToast({ type: 'success', title: 'Signed in to AkatsukiLabs' });
        onSuccess?.();
        onClose?.();
      }
    } catch (err: any) {
      const message = err?.message || '';
      // The user closing the X window is not an error worth shouting about.
      if (/cancelled|closed|dismissed|user closed/i.test(message)) {
        setErrorMsg(null);
      } else {
        const friendly = message || 'X sign-in failed. Please allow popups and retry.';
        setErrorMsg(friendly);
        if (compact) {
          showToast({ type: 'error', title: 'X sign-in failed', description: friendly });
        }
      }
    } finally {
      setIsBusy(false);
    }
  };

  const buttonLabel = label || 'Continue with X';
  const buttonInner = (
    <>
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'}
      >
        <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
      </svg>
      <span>{isBusy ? 'Signing in with X…' : buttonLabel}</span>
    </>
  );

  // Compact: bare button only, for embedding inside a form field.
  if (compact) {
    return (
      <Button
        type="button"
        onClick={handleX}
        disabled={isBusy || !ready}
        className={className || ''}
      >
        {buttonInner}
      </Button>
    );
  }

  return (
    <div className="w-full">
      <Button
        type="button"
        onClick={handleX}
        disabled={isBusy || !ready}
        className={className || 'w-full'}
      >
        {buttonInner}
      </Button>
      {errorMsg && (
        <p className="mt-2 text-xs leading-relaxed text-red-400">{errorMsg}</p>
      )}
    </div>
  );
}
