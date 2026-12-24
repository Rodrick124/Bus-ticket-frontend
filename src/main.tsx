import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { Toaster } from 'sonner';
import { App } from './App.jsx';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { loadLanguage } from './i18n/translate.js';
import { LanguageProvider, startingLanguage } from './state/language.tsx';
import { RealtimeWatcher } from './state/realtime.tsx';
import { SessionProvider } from './state/session.tsx';
import './styles.css';

await loadLanguage(startingLanguage());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Without this, a tap seems to do nothing until the next page's file has loaded. */}
    <BrowserRouter useTransitions={false}>
      <LanguageProvider>
        <SessionProvider>
          {/* Pages have their own. This one is for a crash outside a page. */}
          <ErrorBoundary><App /></ErrorBoundary>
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
