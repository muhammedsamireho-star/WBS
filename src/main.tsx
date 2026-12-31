import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

// Register the PWA service worker only on HTTP(S) origins (skip on local file:// standalone HTML exports)
if (typeof window !== 'undefined' && window.location.protocol !== 'file:') {
  registerSW({immediate: true});
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
