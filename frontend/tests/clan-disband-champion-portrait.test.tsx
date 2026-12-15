import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareDisbandClan, confirmDisbandClan } from '../src/features/clans/services/clans.service';
import { ChampionPortrait } from '../src/features/tournaments/components/ChampionPortrait';
import { TournamentRightRail } from '../src/features/tournaments/components/TournamentRightRail';

test('dissolução envia a mesma justificativa nos dois passos, com token e confirmação', async () => {
  const original = globalThis.fetch;
  const calls: { url: string; method: string; body: any }[] = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: String(init?.method), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(calls.length === 1 ? { ok: true, token: 'signed-token', confirmation: 'DESFAZER AZUL', clanName: 'Azul' } : { ok: true }), { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const reason = 'Encerramento definitivo do clã de testes.';
    const prepared = await prepareDisbandClan(9, reason);
    await confirmDisbandClan(9, prepared.token, prepared.confirmation, reason);
    assert.deepEqual(calls, [
      { url: '/api/clans/9/disband/prepare', method: 'POST', body: { reason } },
      { url: '/api/clans/9/disband', method: 'DELETE', body: { token: 'signed-token', confirmation: 'DESFAZER AZUL', reason } },
    ]);
  } finally { globalThis.fetch = original; }
});
const champion = { userId: 12, username: 'Campeão', titles: 5, avatarUrl: '/uploads/avatar.gif', frameKey: 'frame_founder_mtd' };
test('retrato usa imagem original e moldura equipada, inclusive GIF', () => {
  const h = renderToStaticMarkup(<ChampionPortrait champion={champion}/>);
  assert.match(h, /class="tc-champion-avatar"/);
  assert.match(h, /class="md-avatar-portrait" data-md-frame="frame_founder_mtd"/);
  assert.match(h, /src="\/uploads\/avatar.gif"/);
});
test('campeão sem foto tem inicial; não inventa moldura', () => {
  const h = renderToStaticMarkup(<ChampionPortrait champion={{ ...champion, avatarUrl: null, frameKey: null }}/>);
  assert.match(h, /class="tc-champion-initial"[^>]*>C<\/span>/);
  assert.doesNotMatch(h, /data-md-frame=|<img/);
});
test('moldura personalizada é mantida mesmo na ausência de foto', () => {
  const h = renderToStaticMarkup(<ChampionPortrait champion={{ ...champion, avatarUrl: null, frameKey: 'frame_custom_egypt' }}/>);
  assert.match(h, /data-md-frame="frame_custom_egypt"/);
  assert.match(h, /tc-champion-initial/);
});
test('mini Hall usa o mesmo retrato do Hall principal', () => {
  const h = renderToStaticMarkup(<TournamentRightRail hub={{champions:[champion]}} myMatches={[]} onOpenTournament={()=>{}} onSelectTab={()=>{}}/>);
  assert.match(h, /data-md-frame="frame_founder_mtd"/);
  assert.match(h, /5 título\(s\)/);
});
