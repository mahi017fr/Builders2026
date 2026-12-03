import React, { useEffect, useState } from 'react';
import { X, Mail, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { X_SIGN_IN_ENABLED } from '../../lib/firebase';
import { Button, FormField, inputBaseClass, useToast } from '../ui/Primitives';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'signup';
  onClose: () => void;
  onSuccess: () => void;
  onGoJoin?: () => void;
}

export function AuthModal({
  open,
  initialMode = 'login',
  onClose,
  onSuccess,
  onGoJoin,
}: AuthModalProps) {
  const { signInWithGoogle, signInWithX, signInEmail, resetPasswordEmail } = useAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState<'login' | 'reset'>(
    initialMode === 'login' ? 'login' : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setMode('login');
      setErrorMsg(null);
      setInfoMsg(null);
    }
  }, [open, initialMode]);

  if (!open) return null;

  const handleGoogle = async () => {
    setErrorMsg(null);
    setIsBusy(true);
    try {
      await signInWithGoogle();
      showToast({ type: 'success', title: 'Signed in to BUILDERS' });
      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(
        err?.message || 'Google sign-in failed. Please allow popups and retry.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  // Sign in with X (Twitter). Creators arrive with their X avatar, so
  // their profile picture is their X picture from the very first second.
  const handleX = async () => {
    setErrorMsg(null);
    setIsBusy(true);
    try {
      await signInWithX();
      showToast({ type: 'success', title: 'Signed in to BUILDERS' });
      onSuccess();
      onClose();
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          'X sign-in is not enabled yet in this Firebase project. Use Google Sign-In for now.'
        );
      } else {
        setErrorMsg(
          err?.message || 'X sign-in failed. Please allow popups and retry.'
        );
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setIsBusy(true);
    try {
      if (mode === 'reset') {
        await resetPasswordEmail(email.trim());
        setInfoMsg(
          'Password reset instructions sent if an account exists for that email.'
        );
      } else {
        await signInEmail(email.trim(), password);
        showToast({ type: 'success', title: 'Signed in to BUILDERS' });
        onSuccess();
        onClose();
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          'Email/Password sign-in is not yet enabled in this Firebase project. Use Google Sign-In above, or enable Email/Password under Firebase Console > Authentication > Sign-in method.'
        );
      } else {
        setErrorMsg(err?.message || 'Authentication failed.');
      }
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#0D0D11] border border-amber-400/20 p-6 sm:p-7 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="auth-modal-title" className="font-display text-xl font-semibold text-white">
              {mode === 'login' ? 'Sign in to BUILDERS' : 'Reset Password'}
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              Access your creator review status, campaign applications, and rewards.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="text-zinc-400 hover:text-white p-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {X_SIGN_IN_ENABLED && (
          <Button
            type="button"
            onClick={handleX}
            disabled={isBusy}
            className="w-full"
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
              className="w-4 h-4"
            >
              <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
            </svg>
            <span>Continue with X</span>
          </Button>
        )}

        <Button
          type="button"
          onClick={handleGoogle}
          disabled={isBusy}
          variant={X_SIGN_IN_ENABLED ? 'secondary' : 'primary'}
          className="w-full"
        >
          Continue with Google
        </Button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-white/[0.08]" />
          <span className="shrink mx-3 text-xs text-zinc-500">or with email</span>
          <div className="flex-grow border-t border-white/[0.08]" />
        </div>

        <form onSubmit={handleEmailSubmit} className="space-y-4">
          <FormField label="Email Address" htmlFor="auth-email" required>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.com"
              className={inputBaseClass}
              required
            />
          </FormField>

          {mode !== 'reset' && (
            <FormField label="Password" htmlFor="auth-password" required>
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className={inputBaseClass}
                required
              />
            </FormField>
          )}

          {errorMsg && (
            <div className="rounded-lg bg-rose-950/40 border border-rose-500/30 p-3 text-xs text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="rounded-lg bg-emerald-950/40 border border-emerald-500/30 p-3 text-xs text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          <Button type="submit" variant="secondary" disabled={isBusy} className="w-full">
            <Mail className="w-4 h-4" />
            <span>{mode === 'login' ? 'Sign In with Email' : 'Send Reset Link'}</span>
          </Button>
        </form>

        <div className="flex items-center justify-between text-xs text-zinc-400 pt-1">
          {mode === 'login' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  if (onGoJoin) {
                    onGoJoin();
                  } else {
                    onClose();
                  }
                }}
                className="hover:text-amber-300 transition-colors cursor-pointer"
              >
                New creator? Join BUILDERS
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('reset');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Forgot password?
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Back to sign in
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
