import { apiClient } from '@/lib/api';

export interface ChatMessageItem {
  id: number;
  userId: number;
  username: string;
  avatarUrl: string | null;
  title?: string;
  message: string;
  createdAt: string;
  nicknameColor?: string | null;
}

/** Resposta do envio: `message` vem pronta para entrar no cache; `null` se a publicação falhou. */
export interface SendChatResponse {
  ok: boolean;
  id: number;
  message: ChatMessageItem | null;
}

export interface ChatChannelsResponse {
  channels: Array<{ id: string; label: string; clanId?: number }>;
  canAnnounce: boolean;
  myClan: { id: number; name: string; tag: string; role: string; canInvite?: boolean } | null;
}

export interface OnlinePlayersResponse {
  onlineCount?: number;
  players?: Array<{ id: number; username: string; avatarUrl?: string | null }>;
}

export interface PrivateConversation {
  id: number;
  username: string;
  avatarUrl?: string | null;
  lastMessageAt?: string;
}

export interface ClanInviteItem {
  id: number;
  clanId: number;
  clanName: string;
  clanTag: string;
  senderName: string;
  createdAt: string;
}

export function fetchChatChannels() {
  return apiClient.get<ChatChannelsResponse>('/api/chat/channels', { cache: 'no-store' });
}

export function fetchOnlinePlayers() {
  return apiClient.get<OnlinePlayersResponse>('/api/chat/online', { cache: 'no-store' });
}

export function fetchGlobalChat() {
  return apiClient.get<{ messages: ChatMessageItem[] }>('/api/chat/global', { cache: 'no-store' });
}

export function sendGlobalChat(message: string) {
  return apiClient.post<SendChatResponse>('/api/chat/global', { message });
}

export function fetchClanChat(clanId: number) {
  return apiClient.get<{ messages: ChatMessageItem[] }>(`/api/clans/${clanId}/chat`, {
    cache: 'no-store',
  });
}

export function sendClanChat(clanId: number, message: string) {
  return apiClient.post<SendChatResponse>(`/api/clans/${clanId}/chat`, { message });
}

export function fetchAnnouncementsChat() {
  return apiClient.get<{ messages: ChatMessageItem[] }>('/api/chat/announcements', {
    cache: 'no-store',
  });
}

export function sendAnnouncementChat(title: string, message: string) {
  return apiClient.post<SendChatResponse>('/api/chat/announcements', {
    title,
    message,
  });
}

export function fetchPrivateConversations() {
  return apiClient.get<{ conversations: PrivateConversation[] }>('/api/chat/private', {
    cache: 'no-store',
  });
}

export function fetchPrivateMessages(userId: number) {
  return apiClient.get<{
    participant: { id: number; username: string; avatarUrl?: string | null };
    messages: ChatMessageItem[];
  }>(`/api/chat/private/${userId}`, { cache: 'no-store' });
}

export function sendPrivateMessage(userId: number, message: string) {
  return apiClient.post<SendChatResponse>(`/api/chat/private/${userId}`, { message });
}

export function fetchClanInvites() {
  return apiClient.get<{ invites: ClanInviteItem[] }>('/api/chat/invites', { cache: 'no-store' });
}

export function respondClanInvite(inviteId: number, decision: 'accept' | 'decline') {
  return apiClient.post<{ ok: boolean }>(`/api/chat/invites/${inviteId}/respond`, { decision });
}
