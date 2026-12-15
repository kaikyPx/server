import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient } from '@tanstack/react-query';
import { refreshChatHistory, CHAT_EVENTS } from '@/features/chat/hooks/useChatRealtime';

test('invalida os três históricos e a lista privada sem mexer nos anúncios, convites ou ranking', async () => {
  const qc = new QueryClient();
  const changed = [['chat','messages','global',0,0], ['chat','messages','clan',7,0], ['chat','messages','private',0,9], ['chat','private-list'], ['clans','aaa-chat',1,7]];
  const kept = [['chat','messages','announcements',0,0], ['chat','invites'], ['chat','online'], ['ranking']];
  for (const key of [...changed, ...kept]) qc.setQueryData(key, { messages: [{ id: 1 }] });
  await refreshChatHistory(qc);
  for (const key of changed) assert.equal(qc.getQueryState(key)?.isInvalidated, true);
  for (const key of kept) assert.equal(qc.getQueryState(key)?.isInvalidated, false);
  assert.equal(CHAT_EVENTS.historyChanged, 'chat:history:changed');
  qc.clear();
});

// Um histórico aberto deve buscar as mensagens novamente, sem recarregar a página.
test('consulta ativa recebe os dados atuais após invalidação', async () => {
  const { QueryObserver } = await import('@tanstack/react-query');
  const qc = new QueryClient();
  const key = ['chat','messages','global',0,0];
  let messages = [{ id: 1 }, { id: 2 }];
  const observer = new QueryObserver(qc, { queryKey: key, queryFn: async () => ({ messages }), staleTime: Infinity });
  await observer.refetch();
  const unsubscribe = observer.subscribe(() => {});
  try {
    messages = [{ id: 2 }];
    await refreshChatHistory(qc);
    assert.deepEqual(qc.getQueryData(key), { messages: [{ id: 2 }] });
  } finally { unsubscribe(); qc.clear(); }
});
