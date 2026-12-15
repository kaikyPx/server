import { useEffect } from 'react';

/**
 * Pisca o título da aba enquanto ela está em segundo plano e há um aviso novo
 * (`alertKey`). Para ao voltar para a aba e restaura o título original.
 */
export function useDuelTabAlert(alertKey: string | null, message: string): void {
  useEffect(() => {
    if (!alertKey || typeof document === 'undefined' || !document.hidden) return undefined;
    const original = document.title;
    let showMessage = true;
    document.title = message;
    // Abas em segundo plano limitam timers a ~1 s: o intervalo já respeita isso.
    const timer = window.setInterval(() => {
      showMessage = !showMessage;
      document.title = showMessage ? message : original;
    }, 1000);
    const stop = () => {
      if (document.hidden) return;
      window.clearInterval(timer);
      document.title = original;
      document.removeEventListener('visibilitychange', stop);
    };
    document.addEventListener('visibilitychange', stop);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', stop);
      document.title = original;
    };
  }, [alertKey, message]);
}
