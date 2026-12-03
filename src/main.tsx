import {createRoot} from 'react-dom/client';
import { PrivyProvider } from '@privy-io/react-auth';
import App from './App.tsx';
import './index.css';
import { PRIVY_APP_ID, PRIVY_X_ENABLED } from './lib/privy';

// X sign-in runs through Privy (no Twitter Developer App needed).
// Until the Privy App ID is set, the app renders exactly as before
// (no provider, no X button) — PrivyProvider with an empty App ID
// would throw, so it is only mounted once configured.
const root = (
  PRIVY_X_ENABLED ? (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        loginMethods: ['twitter'],
        appearance: { theme: 'dark', accentColor: '#f59e0b' },
        embeddedWallets: {
          ethereum: { createOnLogin: 'off' },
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
