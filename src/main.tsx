import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { Toaster } from 'sonner';
import { App } from './App.jsx';
import { LanguageProvider } from './state/language.tsx';
import { RealtimeWatcher } from './state/realtime.tsx';
import { SessionProvider } from './state/session.tsx';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <LanguageProvider>
        <SessionProvider>
          <App />
          <RealtimeWatcher />
          {/* Short confirmations after an action. Anything the user must act on stays on the page. */}
          <Toaster
            position="top-center"
            closeButton
            toastOptions={{
              classNames: {
                toast: '!rounded-xl !border-line !font-sans !text-base !text-ink',
                success: '!border-success !bg-success-pale',
                error: '!border-alert !bg-alert-pale',
                actionButton: '!bg-brand-deep',
              },
            }}
          />
        </SessionProvider>
      </LanguageProvider>
    </BrowserRouter>
  </StrictMode>,
);
