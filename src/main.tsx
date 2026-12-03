import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

const SW_CLEANED_KEY = 'noorpath:sw-cleaned:v12';

async function cleanupLegacyServiceWorkers(): Promise<void> {
  if (typeof window === 'undefined') return;
  let hadLegacyRegistration = false;

  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      if (registrations.length > 0) {
        hadLegacyRegistration = true;
        await Promise.all(registrations.map((r) => r.unregister().catch(() => false)));
      }
    }
  } catch {
    // Ignore Service Worker cleanup errors on restricted origins
  }

  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      const legacyKeys = keys.filter(
        (k) => k.startsWith('noorpath-') || k.startsWith('workbox-')
      );
      await Promise.all(legacyKeys.map((k) => window.caches.delete(k).catch(() => false)));
    }
  } catch {
    // Ignore CacheStorage cleanup errors
  }

  if (hadLegacyRegistration) {
    try {
      if (!window.sessionStorage.getItem(SW_CLEANED_KEY)) {
        window.sessionStorage.setItem(SW_CLEANED_KEY, '1');
        window.location.reload();
      }
    } catch {
      // Ignore sessionStorage restriction errors
    }
  }
}

void cleanupLegacyServiceWorkers();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
