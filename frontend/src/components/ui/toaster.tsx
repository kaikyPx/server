import { Toaster as SonnerToaster } from 'sonner';
import '@/styles/game-toast.css';

/**
 * Pilha de notificações do site. Desktop: canto superior direito, abaixo do header.
 * Celular: o Sonner ocupa a largura toda no topo.
 */
export function Toaster() {
  return (
    <SonnerToaster
      theme="dark"
      position="top-right"
      visibleToasts={3}
      gap={10}
      offset={{ top: 86, right: 20 }}
      mobileOffset={{ top: 12, left: 10, right: 10 }}
      className="md-toaster"
      containerAriaLabel="Notificações"
      toastOptions={{ unstyled: true }}
    />
  );
}
