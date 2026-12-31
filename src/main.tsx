import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { savedRemote } from './components/Remote';
import './styles.css';
import './components/newyear/newyear.css';

// Asked before the game takes the code out of the address.
const joining = new URLSearchParams(window.location.search).has('join') || !!savedRemote();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// The service worker makes the game installable (home screen, Android app wrapper)
// and lets it start offline. Only in production builds, so dev reloads stay fresh.
// It fetches the whole game, so on a phone that joins (from a link, or back in a game)
// it waits until the phone has had time to get in.
const JOINING_WAIT_MS = 15000;
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    setTimeout(() => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}), joining ? JOINING_WAIT_MS : 0);
  });
}
