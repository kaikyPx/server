'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const ASSETS = {
  start: 'start-016140.mp3', damage: 'damage-016140.mp3', summon: 'confirm-016140.mp3',
  setMonster: 'confirm-016140.mp3', setSpellTrap: 'confirm-016140.mp3',
  fusion: 'fusion-016140.mp3', equip: 'equip-016140.mp3'
};
const expected = [
  ['duel-start-016105.mp3', 'yu-gi-oh-e-hora-do-duelo-youtube_5jBHHAI.mp3'],
  ['summon-016105.mp3', 'yu-gi-oh-summon_2z9mfko.mp3'],
  ['set-monster-016105.mp3', 'yu-gi-oh-set-card.mp3'],
  ['set-spell-trap-016105.mp3', 'set-card_Xc58iNF.mp3'],
  ['fusion-016105.mp3', 'yu-gi-oh-fusion.mp3'],
  ['equip-016105.mp3', 'yu-gi-oh-equip.mp3'],
  ['damage-016105.mp3', 'yu-gi-oh-life-point-sound-effect.mp3']
];const flush=async()=>{await Promise.resolve(); await Promise.resolve(); await Promise.resolve();};

test('0.16.105: sete arquivos MP3 fornecidos estão incluídos sem transcodificação', () => {
  const crypto = require('node:crypto');
  for (const [asset, filename] of expected) {
    const actual=fs.readFileSync(path.join(root,'frontend/public/assets/audio',asset));
    assert.ok(actual.length>20000,asset);
    assert.match(actual.subarray(0,5).toString('latin1'),/ID3|\xFF\xFB/);
    const original=path.join('/mnt/data',filename);
    if (fs.existsSync(original)) assert.equal(crypto.createHash('sha256').update(actual).digest('hex'),crypto.createHash('sha256').update(fs.readFileSync(original)).digest('hex'));
  }
});
