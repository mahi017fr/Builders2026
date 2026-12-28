import {createRoot} from 'react-dom/client';
import { PrivyProvider } from '@privy-io/react-auth';
import App from './App.tsx';
import './index.css';
import { PRIVY_APP_ID, PRIVY_X_ENABLED } from './lib/privy';

// X sign-in runs through Privy (no Twitter Developer App needed).
// Until the Privy App ID is set, the app renders exactly as before
// (no provider, no X button) — PrivyProvider with an empty App ID
// would throw, so it is only mounted once configured.

// Mobile OAuth return guard: on Android, X/Google authorization can
// return to a DIFFERENT browser than the one that started login
// (e.g. started in Chrome, X app hands back to another browser).
// The Privy state lives in the starting browser, so login can never
// complete in the wrong one. Detect that case (OAuth return params
// present but our start-flag absent), keep the full return URL, strip
// the params so the SDK does not consume/fail them here, and let App
// show a "finish login in Chrome" transfer screen instead.
try {
  const params = new URLSearchParams(window.location.search);
  const isOAuthReturn =
    params.has('privy_oauth_code') || params.has('privy_oauth_state');
  const startedHere = localStorage.getItem('akatsuki-oauth-started');
  if (isOAuthReturn && !startedHere && !params.has('akatsuki_transfer') && /android/i.test(navigator.userAgent)) {
    sessionStorage.setItem('akatsuki-oauth-transfer', window.location.href);
    window.history.replaceState(null, '', window.location.pathname);
  } else if (isOAuthReturn && startedHere) {
    localStorage.removeItem('akatsuki-oauth-started');
  }
} catch { /* storage unavailable: normal flow */ }

const root = (
  PRIVY_X_ENABLED ? (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        loginMethods: ['twitter', 'google'],
        appearance: { theme: 'dark', accentColor: '#f59e0b' },
        embeddedWallets: {
          // Auto-create an EVM wallet for users without one. NOTE: this
          // only fires for logins through the Privy modal — our X login
          // uses headless useLoginWithOAuth, so PrivySessionSync also
          // creates the wallet explicitly (see there). Solana stays off
          // (USDC payouts are EVM).
          ethereum: { createOnLogin: 'users-without-wallets' },
          solana: { createOnLogin: 'off' },
        },
      }}
    >
      <App />
    </PrivyProvider>
  ) : (
    <App />
  )
);

createRoot(document.getElementById('root')!).render(root);
