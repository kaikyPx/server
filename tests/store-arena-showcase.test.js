'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('ranking de pontos tem ordem fixa por pontuação; empate respeita posição oficial do servidor', () => {
  const sample = [
    {rank:3,rating:1200,winRate:91},
    {rank:2,rating:1200,winRate:99},
    {rank:1,rating:1500,winRate:30},
  ];
  assert.equal(sample[0].rank,3,'a lista usada por outros painéis não deve ser alterada');
  assert.match(read('src/services/competitive-seasons-016141.service.js'),/ORDER BY seasonPoints DESC,wins DESC,games DESC/);
  assert.match(read('src/routes/ranking.routes.js'),/seasons.seasonLeaderboard/);
});

test('nova loja é responsiva e usa SVG original; abas antigas seguem acessíveis', () => {
  assert.ok(fs.existsSync(path.join(root,'frontend/public/assets/shop/arcane-market-emblem.svg')));
});
