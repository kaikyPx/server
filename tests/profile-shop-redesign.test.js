const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const authRoute = fs.readFileSync(path.join(root, 'src/routes/auth.routes.js'), 'utf8');
const shopRoute = fs.readFileSync(path.join(root, 'src/routes/shop.routes.js'), 'utf8');
const rankingRoute = fs.readFileSync(path.join(root, 'src/routes/ranking.routes.js'), 'utf8');
const schema = fs.readFileSync(path.join(root, 'database/schema.sql'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'database/migrations/008_player_profiles.sql'), 'utf8');

test('rota de perfil aceita nome e foto e o ranking expõe o avatar', () => {
  assert.match(authRoute, /router\.patch\('\/profile'/);
  assert.match(authRoute, /AVATAR_LIMIT_BYTES = 512 \* 1024/);
  assert.match(authRoute, /randomUUID\(\)/);
  assert.match(fs.readFileSync(path.join(root, 'src/services/competitive-seasons-016141.service.js'), 'utf8'), /u\.avatar_url AS avatarUrl/);
  assert.match(rankingRoute, /seasonLeaderboard/);
});
test('migração de perfil é compatível com banco antigo e schema novo', () => {
  assert.match(schema, /avatar_url VARCHAR\(500\) NULL/);
  assert.match(migration, /information_schema\.COLUMNS/);
  assert.match(migration, /ADD COLUMN avatar_url VARCHAR\(500\) NULL/);
});

test('loja lista o catálogo paginado com os filtros pedidos', () => {
  assert.match(shopRoute, /router\.get\('\/catalog'/);
  assert.match(shopRoute, /router\.get\('\/structures'/);
  assert.match(shopRoute, /router\.post\('\/structures\/:slug\/buy'/);
  assert.match(shopRoute, /router\.post\('\/cards\/:id\/buy'/);
  assert.match(shopRoute, /listStructureDecks\(\)/);
  assert.match(shopRoute, /getStructureForPurchase\(connection/);});

