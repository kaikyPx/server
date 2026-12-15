'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

test('v0.14.88 registra endpoint público e mantém cache de perfil e troféus atualizado', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const server = read('server.js');
  assert.equal(pkg.version, '0.16.14');
  assert.equal(lock.version, '0.16.14');
  assert.match(server, /app\.use\('\/api\/profiles', profilesRouter\)/);
  assert.match(server, /version: APP_VERSION/);
});

test('endpoint de perfil mostra apenas dados públicos e deriva troféus de torneios concluídos', () => {
  const route = read('src/routes/profiles.routes.js');
  assert.match(route, /router\.get\('\/:id'/);
  assert.match(route, /SELECT id, username, avatar_url, rating, created_at FROM users/);
  assert.match(route, /rankedStats/);
  assert.match(route, /t\.status='completed'/);
  assert.match(route, /tp\.status='champion'.*pr\.placement=1/s);
  assert.match(route, /tp\.status='runner_up'.*pr\.placement=2/s);
  assert.match(route, /tp\.status='third_place'.*pr\.placement=3/s);
  assert.match(route, /trophyCounts/);
  assert.match(route, /Cache-Control/);
  assert.doesNotMatch(route, /SELECT id, username, avatar_url, rating, created_at, email/i);
  assert.doesNotMatch(route, /password_hash|tournament_chips|avatarData|collectionCards|ownedDecks/);
  assert.match(route, /nunca inclui e-mail, saldos, conteúdo de decks, inventário integral ou tokens/);
  assert.match(route, /JOIN cards c ON c.id=uc.card_id AND c.is_in_game=TRUE/);
  assert.match(route, /LIMIT 8/);
  assert.match(route, /d.status='finished'/);
  assert.match(route, /LIMIT 100/);
});

test('os três assets de troféu são PNGs quadrados com canal alfa transparente', () => {
  for (const file of ['trophy-gold.png', 'trophy-silver.png', 'trophy-bronze.png']) {
    const data = fs.readFileSync(path.join(root, 'frontend/public/assets/trophies', file));
    assert.deepEqual([...data.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${file}: assinatura PNG`);
    assert.equal(data.readUInt32BE(16), 600, `${file}: largura`);
    assert.equal(data.readUInt32BE(20), 600, `${file}: altura`);
    assert.equal(data[25], 6, `${file}: tipo de cor RGBA com alpha`);
  }
});
