/**
 * Notificações do sistema para "duelo encontrado". A permissão é pedida no clique em
 * "Buscar duelo" (o navegador só aceita o pedido dentro de um gesto do usuário) e a
 * notificação só sai com a aba em segundo plano. Exige HTTPS (ou localhost).
 */

const ICON = '/assets/metaduel-emblem.svg';

function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window && window.isSecureContext !== false;
}

/** Pede a permissão uma única vez; negada ou já concedida, não insiste. */
export function requestDuelNotificationPermission(): void {
  if (!notificationsSupported() || window.Notification.permission !== 'default') return;
  void window.Notification.requestPermission().catch(() => undefined);
}

export interface DuelNotificationContent {
  tag: string;
  title: string;
  body: string;
}

/** Mostra a notificação se a aba estiver oculta e houver permissão; devolve quem fechá-la. */
export function showDuelNotification(content: DuelNotificationContent): (() => void) | null {
  if (!notificationsSupported() || window.Notification.permission !== 'granted' || !document.hidden) {
    return null;
  }
  try {
    const notification = new window.Notification(content.title, {
      body: content.body,
      tag: content.tag,
      icon: ICON,
      requireInteraction: true,
    });
    // Clicar traz a aba de volta: o overlay continua lá esperando "Entrar no duelo".
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
    return () => notification.close();
  } catch {
    // Alguns navegadores móveis só aceitam notificação via service worker.
    return null;
  }
}
