import { useEffect } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';

const CHUNK_RELOAD_KEY = 'md_chunk_reload_at';

function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = String(error.message || '');
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    error.name === 'ChunkLoadError'
  );
}

export function RouteErrorBoundary() {
  const error = useRouteError();
  const staleChunk = isChunkLoadError(error);

  useEffect(() => {
    if (!staleChunk) return;
    try {
      const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
      if (!Number.isFinite(lastReload) || Date.now() - lastReload > 15_000) {
        sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
        window.location.reload();
      }
    } catch {
      // Fallback para o botão manual de recarregar
    }
  }, [staleChunk]);

  let title = staleChunk ? 'Nova versão disponível' : 'Erro inesperado na página';
  let detail = staleChunk
    ? 'O jogo foi atualizado enquanto esta aba estava aberta. Recarregue para carregar os arquivos mais recentes.'
    : 'Não foi possível exibir esta seção no momento.';

  if (isRouteErrorResponse(error)) {
    title = `Erro ${error.status}`;
    detail = error.statusText || detail;
  } else if (!staleChunk && error instanceof Error) {
    detail = error.message || detail;
  }

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-4 px-6 py-12 text-center">
      <div className="md-panel w-full rounded-2xl p-8">
        <p className="md-eyebrow mb-2">METADUEL · RECUPERAÇÃO</p>
        <h1 className="font-serif text-2xl font-bold text-ivory">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{detail}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            ↻ Recarregar página
          </button>
          <a href="/" className="btn btn-outline">
            ← Voltar ao início
          </a>
        </div>
      </div>
    </main>
  );
}
