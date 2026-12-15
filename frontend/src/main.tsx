import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppProviders } from '@/app/providers';
import { AppRouter } from '@/app/router';
import '@/styles/globals.css';

// Recuperação automática quando um deploy/build gera novos hashes de chunks
// enquanto o usuário ainda está com uma aba aberta na versão anterior.
const CHUNK_RELOAD_KEY = 'md_chunk_reload_at';
window.addEventListener('vite:preloadError', (event) => {
  try {
    const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
    if (!Number.isFinite(lastReload) || Date.now() - lastReload > 15_000) {
      event.preventDefault();
      sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
      window.location.reload();
    }
  } catch {
    // Se sessionStorage estiver indisponível, deixa o ErrorBoundary tratar.
  }
});

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Elemento #root não encontrado no documento.');
}

createRoot(rootElement).render(
  <StrictMode>
    <AppProviders>
      <AppRouter />
    </AppProviders>
  </StrictMode>,
);
