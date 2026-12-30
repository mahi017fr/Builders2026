import {createRoot} from 'react-dom/client';
import { PrivyProvider } from '@privy-io/react-auth';
import App from './App.tsx';
import './index.css';
import { PRIVY_APP_ID, PRIVY_X_ENABLED } from './lib/privy';
import { base } from 'viem/chains';

// X sign-in runs through Privy (no Twitter Developer App needed).
// Until the Privy App ID is set, the app renders exactly as before
// (no provider, no X button) — PrivyProvider with an empty App ID
// would throw, so it is only mounted once configured.


const root = (
  PRIVY_X_ENABLED ? (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        loginMethods: ['twitter', 'google'],
        defaultChain: base,
        supportedChains: [base],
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
