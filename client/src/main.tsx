import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('/sw.js')
    .then((reg) => {
      function update() {
        if (reg.waiting && navigator.serviceWorker.controller) {
          const button = document.createElement('button');
          button.textContent = 'Update ready · reopen all gemacht tabs';
          button.onclick = () => button.remove();
          document.body.prepend(button);
        }
      }
      update();
      reg.onupdatefound = () =>
        reg.installing?.addEventListener('statechange', update);
    })
    .catch(() => {});
}
