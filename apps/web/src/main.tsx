import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { App } from './App.tsx';
import './index.css';

function PwaAppRoot() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  return (
    <App
      pwaUpdate={{
        needRefresh,
        onReload: () => {
          void updateServiceWorker(true);
        },
      }}
    />
  );
}

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Missing #root mount element.');
}

createRoot(rootEl).render(
  <StrictMode>
    <PwaAppRoot />
  </StrictMode>,
);
