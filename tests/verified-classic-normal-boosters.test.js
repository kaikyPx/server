'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  VERIFIED_CLASSIC_NORMALS, VERIFIED_CLASSIC_NORMAL_IDS, ensureVerifiedClassicNormalMonsters
} = require('../src/game/verified-classic-normal-monsters');
const { isApprovedGameCard, isNormalMonster } = require('../src/game/card-eligibility');
const { isAllowedSetCard } = require('../src/game/available-card-pool');
const { mergeLocalizedSetCards } = require('../src/services/ygoprodeck.service');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { mergeApprovedOfficialNormals } = require('../src/game/booster-normal-fallback');
const { SPELL_RULER_CARD_NAMES } = require('../src/game/spell-ruler-pack');
const { TOURNAMENT_PACK_CARD_NAMES } = require('../src/game/tournament-pack');
const { TOURNAMENT_PACK_2_NAMES } = require('../src/game/tournament-pack-2');

const manifests = {
  'Spell Ruler': SPELL_RULER_CARD_NAMES,
  'Tournament Pack: 1st Season': TOURNAMENT_PACK_CARD_NAMES,
  'Tournament Pack: 2nd Season': TOURNAMENT_PACK_2_NAMES
};

test('as nove Normais recuperadas possuem passcodes únicos, pertencem aos sets e têm tipos/datas válidos', () => {
  assert.equal(VERIFIED_CLASSIC_NORMALS.length, 9);
  assert.equal(new Set(VERIFIED_CLASSIC_NORMAL_IDS).size, 9);
  for (const card of VERIFIED_CLASSIC_NORMALS) {
    assert.ok(manifests[card.set].includes(card.name), card.name);
    assert.ok(card.date <= '2003-12-31');
    assert.ok(Number.isInteger(card.atk) && Number.isInteger(card.def));
    const candidate = { id: card.id, name: card.name, card_type: 'Normal Monster', first_tcg_date: card.date };
    assert.equal(isNormalMonster(candidate), true, card.name);
    assert.equal(isApprovedGameCard(candidate), true, card.name);
    assert.equal(isAllowedSetCard(candidate, new Set(VERIFIED_CLASSIC_NORMAL_IDS)), true, card.name);
    // Não substitui whitelist de efeitos por uma permissão geral para monstros.
    assert.equal(isApprovedGameCard({ ...candidate, id: 998877665, name: 'Unknown Effect Monster', card_type: 'Effect Monster' }), false);
  }
});

test('fallback é idempotente, insere somente cartas sem efeito e não altera nenhuma linha existente', async () => {
  const calls = [];
  const pool = { async execute(sql, params) {
    calls.push({ sql, params });
    assert.match(sql, /^INSERT IGNORE INTO cards/);
    assert.match(sql, /'Normal Monster'/);
    assert.match(sql, /is_in_game\)\s+VALUES/);
    assert.ok(!/DELETE|UPDATE cards|card_pack_cards|user_cards/i.test(sql));
    return [{ affectedRows: calls.length <= 5 ? 1 : 0 }];
  } };
  const inserted = await ensureVerifiedClassicNormalMonsters(pool);
  assert.equal(inserted, 5);
  assert.deepEqual(calls.map(c => c.params[0]), VERIFIED_CLASSIC_NORMAL_IDS);
});

const setCard = (id, name, setName, text) => ({
  id, name, description: text, sets: [{ setName, setRarity: 'Common' }]
});

test('união dos idiomas recupera Normais do EN sem perder texto PT nem incluir cartas de outros sets', () => {
  const pt = [setCard(101, 'Carta A', 'Spell Ruler', 'texto PT')];
  const en = [setCard(101, 'Card A', 'Spell Ruler', 'text EN'),
    setCard(102, 'Psychic Kappa', 'Spell Ruler', 'English fallback'),
    setCard(103, 'Other card', 'Another Set', 'external')];
  const merged = mergeLocalizedSetCards('Spell Ruler', pt, en);
  assert.deepEqual(merged.map(card => card.id), [101, 102]);
  assert.equal(merged[0].name, 'Card A');
  assert.equal(merged[0].description, 'texto PT');
  assert.equal(merged[1].name, 'Psychic Kappa');
  assert.deepEqual(mergeLocalizedSetCards('Spell Ruler', [], en).map(card => card.id), [101,102]);
});

test('loja recompõe Normais aprovados mesmo que a API retorne a lista parcial', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const shop = fs.readFileSync(path.join(__dirname, '../src/services/shop.service.js'), 'utf8');
  assert.match(shop, /backfillOfficialNormalCandidates\(candidates, PACK_CARD_NAMES\)/);
  assert.match(shop, /backfillOfficialNormalCandidates\(candidates, METAL_RAIDERS_CARD_NAMES\)/);
  assert.match(shop, /backfillOfficialNormalCandidates\(candidates, SPELL_RULER_CARD_NAMES\)/);
  assert.match(shop, /if \(!managedSlugs\.has\(SET_SLUG\)\)/);
});

test('Dharma Cannon não recebe efeito de Giant Rat; Giant Rat usa passcode correto', () => {
  assert.equal(getEffectDefinition({ id: 96967123, name: 'Dharma Cannon' }), null);
  assert.equal(getEffectDefinition({ id: 97017120, name: 'Giant Rat' })?.key, 'giant_rat');
  assert.equal(isApprovedGameCard({ id: 96967123, name:'Dharma Cannon', card_type:'Normal Monster', first_tcg_date:'2002-10-01'}), true);
});

test('fallback de LOB/MRD/SRL não duplica IDs nem acrescenta nomes fora do manifesto', () => {
  const before = [{id: 100, rarity:'rare',weight:567}];
  const rows = [{id:100,name:'Test Normal'}, {id:101,name:'Test Normal 2'}, {id:102,name:'Another Set'}];
  const merged = mergeApprovedOfficialNormals(before, ['Test Normal','Test Normal 2'], rows);
  assert.deepEqual(merged,[{id:100,rarity:'rare',weight:567},{id:101,rarity:'common',weight:875}]);
});
