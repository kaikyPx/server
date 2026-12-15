import { io, type Socket } from 'socket.io-client';

let socketInstance: Socket | null = null;

/**
 * Instância controlada do Socket.IO client.
 * - Usa o cookie HttpOnly `duel_session` automaticamente (`withCredentials: true`).
 * - Só conecta quando explicitamente chamado via `connectSocket()`, evitando conexões
 *   desnecessárias em rotas públicas (ex.: /login, páginas legais).
 */
export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io({
      path: '/socket.io',
      autoConnect: false,
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 8000,
      randomizationFactor: 0.5,
    });
  }
  return socketInstance;
}

export function connectSocket(): Socket {
  const socket = getSocket();
  if (!socket.connected) {
    socket.connect();
  }
  return socket;
}

export function disconnectSocket(): void {
  if (socketInstance?.connected) {
    socketInstance.disconnect();
  }
}
