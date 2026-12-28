import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@web/styles/tokens.css';
import { registerServiceWorker } from '@web/offline/register-sw';
import { App } from './App';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Elemento #root não encontrado para inicializar o Canário.');
}

void registerServiceWorker();

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
