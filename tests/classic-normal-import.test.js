'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { toolingFile } = require('./helpers/optional-tooling');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const importScript = toolingFile('scripts/import-classic-normal-monsters.js');
const catalog = fs.readFileSync(path.join(root, 'src/services/game-catalog.service.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('há um comando idempotente para importar e aprovar Monstros Normais clássicos em lote', { skip: importScript.skip }, () => {
  const script = importScript.read();
  assert.equal(pkg.scripts['import:normals:2003'], 'node scripts/import-classic-normal-monsters.js');
  assert.match(script, /cardinfo\.php\?misc=yes/);
  assert.match(script, /isVerifiedClassicNormalMonster\(eligibilityRow\(card\)\)/);
  assert.match(script, /ON DUPLICATE KEY UPDATE/);
  assert.match(script, /await ensureGameCatalog\(\)/);
  assert.match(script, /classic-normal-monsters-through-2003\.json/);
});

test('importadores clássicos não podem reativar cartas fora do catálogo anual', () => {
  const {spawnSync}=require('node:child_process');
  for(const key of ['import:classic','import:normals:2003']){
    const result=spawnSync('npm',['run',key],{cwd:root,encoding:'utf8'});
    assert.equal(result.status,1);assert.match(result.stderr,/Importador antigo desativado/);assert.match(result.stderr,/catalog:release/);
  }
  assert.equal(pkg.scripts['catalog:release'],'node scripts/ocg-catalog-release.js');
  assert.doesNotMatch(catalog,/UPDATE cards|isAllowedSetCard|normalRows|CURATED_SUMMON_CARD_IDS|CURATED_CARD_IDS/i);
});
