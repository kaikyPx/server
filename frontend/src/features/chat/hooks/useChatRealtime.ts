import { useEffect, useState } from "react";
import type { Query, QueryClient } from "@tanstack/react-query";
import { connectSocket } from "@/lib/socket";
import type { ChatMessageItem } from "@/features/chat/services/chat.service";

/** Eventos emitidos pelo backend (src/services/chat-realtime.service.js). */
export const CHAT_EVENTS = {
  global: "chat:global:new",
  clan: "chat:clan:new",
  private: "chat:private:new",
  announcement: "chat:announcement:new",
  clanInvited: "chat:clan:invited",
  presence: "chat:presence:changed",
  historyChanged: "chat:history:changed",
} as const;

/** Sem socket, o chat volta a consultar o servidor (mais devagar que o antigo polling). */
export const FALLBACK_MESSAGES_POLL_MS = 15000;
export const FALLBACK_ONLINE_POLL_MS = 30000;
const MAX_CACHED_MESSAGES = 100;

type MessagesData = { messages: ChatMessageItem[] } & Record<string, unknown>;
type MessagesKey = readonly ["chat", "messages", string, number, number];

/**
 * Junta uma mensagem ao cache sem duplicar (o envio responde com ela e o socket também
 * a entrega) e mantém a ordem por id, mesmo que o evento chegue antes do GET terminar.
 */
export function mergeChatMessage<T extends MessagesData>(
  data: T | undefined,
  message: ChatMessageItem,
): T | undefined {
  if (!data) return data;
  if (data.messages.some((item) => item.id === message.id)) return data;
  const messages = [...data.messages, message]
    .sort((a, b) => a.id - b.id)
    .slice(-MAX_CACHED_MESSAGES);
  return { ...data, messages };
}

function messagesKey(query: Query): MessagesKey | null {
  const key = query.queryKey;
  return key[0] === "chat" && key[1] === "messages"
    ? (key as unknown as MessagesKey)
    : null;
}

export type ChatCacheTarget =
  | { channel: "global" }
  | { channel: "announcements" }
  | { channel: "clan"; clanId: number }
  | { channel: "private"; conversationUserId: number };

function matchesTarget(key: MessagesKey, target: ChatCacheTarget): boolean {
  if (key[2] !== target.channel) return false;
  if (target.channel === "clan") return key[3] === target.clanId;
  if (target.channel === "private") return key[4] === target.conversationUserId;
  return true;
}

export function appendChatMessage(
  qc: QueryClient,
  target: ChatCacheTarget,
  message: ChatMessageItem,
): void {
  qc.setQueriesData<MessagesData>(
    {
      predicate: (query) => {
        const key = messagesKey(query);
        return key !== null && matchesTarget(key, target);
      },
    },
    (data) => mergeChatMessage(data, message),
  );
}

export async function refreshChatHistory(qc: QueryClient): Promise<void> {
  const filter = { predicate: (query: Query) => {
    const key = messagesKey(query);
    return (key !== null && ["global", "private", "clan"].includes(key[2])) ||
      (query.queryKey[0] === "chat" && query.queryKey[1] === "private-list") ||
      (query.queryKey[0] === "clans" && query.queryKey[1] === "aaa-chat");
  } };
  await qc.cancelQueries(filter);
  await qc.invalidateQueries(filter);
}

function isMessage(value: unknown): value is ChatMessageItem {
  const m = value as ChatMessageItem | null;
  return Boolean(m) && Number.isSafeInteger(m!.id) && typeof m!.message === "string";
}

/**
 * Liga o chat ao socket: mensagens novas entram direto no cache e a lista de online só é
 * buscada quando o servidor avisa que mudou. Ao reconectar, refaz as consultas para trazer
 * o que chegou enquanto a conexão estava caída. Retorna se o socket está conectado, para a
 * página ligar o polling de reserva só quando ele faltar.
 */
export function useChatRealtime(qc: QueryClient): boolean {
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const socket = connectSocket();
    setConnected(socket.connected);
    // Conectando ainda na montagem: o GET inicial pode perder o que chegar até o connect.
    let wasDisconnected = !socket.connected;

    const onConnect = () => {
      setConnected(true);
      if (!wasDisconnected) return;
      wasDisconnected = false;
      void qc.invalidateQueries({ queryKey: ["chat"] });
    };
    const onDisconnect = () => {
      wasDisconnected = true;
      setConnected(false);
    };
    const onGlobal = (p: { message?: unknown }) => {
      if (isMessage(p?.message)) appendChatMessage(qc, { channel: "global" }, p.message);
    };
    const onAnnouncement = (p: { message?: unknown }) => {
      if (isMessage(p?.message))
        appendChatMessage(qc, { channel: "announcements" }, p.message);
    };
    const onClan = (p: { clanId?: number; message?: unknown }) => {
      if (isMessage(p?.message) && Number.isSafeInteger(p.clanId))
        appendChatMessage(qc, { channel: "clan", clanId: p.clanId! }, p.message);
    };
    const onPrivate = (p: { conversationUserId?: number; message?: unknown }) => {
      if (isMessage(p?.message) && Number.isSafeInteger(p.conversationUserId))
        appendChatMessage(
          qc,
          { channel: "private", conversationUserId: p.conversationUserId! },
          p.message,
        );
      void qc.invalidateQueries({ queryKey: ["chat", "private-list"] });
    };
    const onClanInvited = () => {
      void qc.invalidateQueries({ queryKey: ["chat", "invites"] });
    };
    const onPresence = () => {
      void qc.invalidateQueries({ queryKey: ["chat", "online"] });
    };

    const onHistoryChanged = () => { void refreshChatHistory(qc); };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on(CHAT_EVENTS.global, onGlobal);
    socket.on(CHAT_EVENTS.announcement, onAnnouncement);
    socket.on(CHAT_EVENTS.clan, onClan);
    socket.on(CHAT_EVENTS.private, onPrivate);
    socket.on(CHAT_EVENTS.clanInvited, onClanInvited);
    socket.on(CHAT_EVENTS.presence, onPresence);
    socket.on(CHAT_EVENTS.historyChanged, onHistoryChanged);
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off(CHAT_EVENTS.global, onGlobal);
      socket.off(CHAT_EVENTS.announcement, onAnnouncement);
      socket.off(CHAT_EVENTS.clan, onClan);
      socket.off(CHAT_EVENTS.private, onPrivate);
      socket.off(CHAT_EVENTS.clanInvited, onClanInvited);
      socket.off(CHAT_EVENTS.presence, onPresence);
      socket.off(CHAT_EVENTS.historyChanged, onHistoryChanged);
    };
  }, [qc]);

  return connected;
}
