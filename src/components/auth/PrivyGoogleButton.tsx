import React, { useState } from 'react';
import { useLinkAccount, useLoginWithOAuth, usePrivy } from '@privy-io/react-auth';
import { useAuth } from '../../context/AuthContext';
import { exchangePrivyTokenForFirebase } from '../../lib/privy';
import { Button, useToast } from '../ui/Primitives';

interface PrivyGoogleButtonProps {
  onSuccess?: () => void;
  onClose?: () => void;
  className?: string;
  label?: string;
}

/**
 * "Continue with Google" — OPTIONAL Google sign-in via Privy
 * (2026-12-28: X login is mandatory for creators, Google is not).
 *
 * Same bridge as X: Privy Google OAuth -> Privy access token ->
 * /api/firebase-token -> Firebase custom token. A Google-only user
 * lands signed in but gated (needsXLink) until they connect X; once
 * Google is linked to the same Privy user as X, either login reaches
 * the same account/profile/wallet. The Google photo is never used as
 * the creator avatar (bridge sends no picture claim for Google).
 */
export function PrivyGoogleButton({
  onSuccess,
  onClose,
  className,
  label,
}: PrivyGoogleButtonProps) {
  const { initOAuth } = useLoginWithOAuth();
  const { getAccessToken, ready, authenticated, user: privyUser, logout: privyLogout } =
    usePrivy();
  const { linkGoogle } = useLinkAccount();
  const { signInWithCustomToken, firebaseUser, autoSyncBlockedRef } = useAuth();
  const { showToast } = useToast();
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const bridge = async () => {
    const privyToken = await getAccessToken();
    if (!privyToken) throw new Error('Could not get a sign-in token. Please try again.');
    const exchange = await exchangePrivyTokenForFirebase(privyToken);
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
  };

  const handleGoogle = async () => {
    setErrorMsg(null);
    setIsBusy(true);
    try {
      let endedLeftoverSession = false;
      if (authenticated && !firebaseUser && autoSyncBlockedRef.current) {
        try { await privyLogout(); } catch { /* fresh OAuth still runs */ }
        endedLeftoverSession = true;
      }
      autoSyncBlockedRef.current = false;
      const hasGoogle = (privyUser?.linkedAccounts || []).some(
        (a: any) => a?.type === 'google_oauth'
      );
      // Already in a Privy session (e.g. X creator securing the
      // account): link Google to the same Privy user.
      if (authenticated && !endedLeftoverSession && !hasGoogle) {
        { try { localStorage.setItem('akatsuki-oauth-started', '1'); } catch { /* ignore */ } linkGoogle(); };
        return;
      }
      if (authenticated && !endedLeftoverSession) {
        await bridge();
        return;
      }
      try { localStorage.setItem('akatsuki-oauth-started', '1'); } catch { /* ignore */ }
      await initOAuth({ provider: 'google' });
      // Popup completion (no redirect): bridge now. After a redirect,
      // PrivySessionSync bridges automatically on return.
      if (await getAccessToken()) await bridge();
    } catch (err: any) {
      const message = err?.message || '';
      if (!/cancelled|closed|dismissed|user closed/i.test(message)) {
        setErrorMsg(message || 'Google sign-in failed. Please allow popups and retry.');
      }
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="w-full">
      <Button
        type="button"
        variant="secondary"
        onClick={handleGoogle}
        disabled={isBusy || !ready}
        className={className || 'w-full'}
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
          <path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.3h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.3-2.1 3.7-5.2 3.7-8.8z"/>
          <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.2 1.2-3.2 0-5.9-2.1-6.8-5L1.3 17.3C3.3 21.3 7.3 24 12 24z"/>
          <path fill="#FBBC05" d="M5.2 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.7.4-2.4L1.3 6.7C.5 8.3 0 10.1 0 12s.5 3.7 1.3 5.3l3.9-2.9z"/>
          <path fill="#EA4335" d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.3-3.2C17.9 1.1 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.7l3.9 2.9c.9-2.8 3.6-4.9 6.8-4.9z"/>
        </svg>
        <span>{isBusy ? 'Signing in with Google…' : label || 'Continue with Google'}</span>
      </Button>
      {errorMsg && (
        <p className="mt-2 text-xs leading-relaxed text-red-400">{errorMsg}</p>
      )}
    </div>
  );
}
