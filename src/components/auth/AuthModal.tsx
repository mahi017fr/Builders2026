import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { PRIVY_X_ENABLED } from '../../lib/privy';
import { PrivyXButton } from './PrivyXButton';
import { PrivyGoogleButton } from './PrivyGoogleButton';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'signup';
  onClose: () => void;
  onSuccess: () => void;
  onGoJoin?: () => void;
}

// Sign-in: X is mandatory for creators, Google is optional
// (Mahi, 2026-12-28). Google-only users must connect X after signing
// in before the dashboard/Join opens.
// X sign-in is handled by <PrivyXButton> (Privy manages the X OAuth —
// no Twitter Developer App needed). It lives in its own component
// because it calls usePrivy, which needs <PrivyProvider>. The bridge
// (/api/firebase-token) links the X handle to an existing AkatsukiLabs
// profile when one exists, so creators who joined earlier keep their
// account, profile and admin access.
export function AuthModal({
  open,
  initialMode = 'login',
  onClose,
  onSuccess,
  onGoJoin,
}: AuthModalProps) {
  useEffect(() => {
    if (open) {
      // No per-open state to reset (X-only modal).
    }
  }, [open, initialMode]);

  if (!open) return null;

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
              Sign in to AkatsukiLabs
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

        {PRIVY_X_ENABLED ? (
          <div className="space-y-3">
            <PrivyXButton onSuccess={onSuccess} onClose={onClose} />
            <PrivyGoogleButton onSuccess={onSuccess} onClose={onClose} />
            <p className="text-[11px] leading-relaxed text-zinc-500 text-center">
              X account is required for creators. Signing in with Google?
              You will connect your X account right after.
            </p>
          </div>
        ) : (
          <p className="text-sm text-zinc-400">
            Sign-in with X is not configured yet. Please try again later.
          </p>
        )}

        <div className="flex items-center justify-center text-xs text-zinc-400 pt-1">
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
            New creator? Join AkatsukiLabs
          </button>
        </div>
      </div>
    </div>
  );
}
