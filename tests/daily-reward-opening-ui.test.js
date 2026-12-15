'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const { rewardCalendar } = require('../src/game/daily-login-rewards');

test('dias com boosters são exclusivos e o calendário preserva Diamantes e Ouro nos demais dias', () => {
  const rewards = rewardCalendar();
  assert.equal(rewards.length, 30);
  assert.equal(rewards.filter(day => day.packSlug).length, 9);
  for (const reward of rewards) {
    assert.equal(reward.coins, reward.packSlug ? 0 : 3000, `dia ${reward.day} deve ter Ouro coerente`);
    assert.equal(reward.extraGold, 0, `sem bônus extra de Ouro no dia ${reward.day}`);
  }
  assert.equal(rewards[29].packSlug, 'tournament-pack-1st-season');
  assert.equal(rewards[29].coins, 0);
  for (const day of [7, 14, 21, 28]) {
    assert.equal(rewards[day - 1].coins, 3000);
    assert.equal(rewards[day - 1].diamonds, 20);
  }
});

test('resgate mostra modal de prêmios e usa a revelação existente, sem comprar outro pack', () => {
  const route = read('src/routes/daily-rewards.routes.js');

  assert.match(route, /packId, packName: packName \|\| reward\.packName, packCoverImage, cards/);
});

test('assets locais de Ouro, Diamantes e das quatro coleções do calendário estão instalados', () => {
  for (const file of ['gold.svg', 'diamonds.svg']) {
    const asset = read(`frontend/public/assets/rewards/${file}`);
    assert.match(asset, /<svg\b/);
    assert.match(asset, /<\/svg>/);
  }
  for (const file of ['metaduel-lob-blue-eyes-pack.jpg', 'metaduel-mrd-pack.jpg', 'metaduel-spell-ruler-pack.jpg', 'metaduel-tournament-pack.jpg']) {
    const asset = fs.readFileSync(path.join(root, 'frontend/public/assets/packs', file));
    // A arte pode ser PNG ou WebP mesmo com a extensão histórica .jpg: valida o formato real.
    const isJpeg = asset[0] === 0xff && asset[1] === 0xd8 && asset[2] === 0xff;
    const isPng = asset.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      && asset.toString('ascii', 12, 16) === 'IHDR';
    const isWebp = asset.toString('ascii', 0, 4) === 'RIFF'
      && asset.toString('ascii', 8, 12) === 'WEBP';
    assert.ok(isJpeg || isPng || isWebp, `imagem inválida: ${file} (esperado JPEG/PNG/WebP)`);
    assert.ok(asset.length > 100000);
  }
});
