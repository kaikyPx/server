'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { CURATED_CARD_IDS } = require('../src/game/card-pool');
const {
  isClassicEligible, isNormalMonster, isVerifiedClassicNormalMonster,
  hasImplementedEffect, hasValidatedEffect, isApprovedGameCard
} = require('../src/game/card-eligibility');
const { isAllowedSetCard } = require('../src/game/available-card-pool');
const { SPELL_RULER_CARD_NAMES, SPELL_RULER_CATALOG_CARD_IDS } = require('../src/game/spell-ruler-pack');

const SPELL_RULER_CARDS = [
  { id: 45778932, name: 'Rising Air Current', card_type: 'Spell Card', key: 'rising_air_current', effect: true },
  { id: 84834865, name: 'Flying Kamakiri #1', card_type: 'Effect Monster', key: 'flying_kamakiri_1', effect: true },
  { id: 19406822, name: 'Kotodama', card_type: 'Effect Monster', key: 'kotodama', effect: true },
  { id: 7892180, name: 'Psychic Kappa', card_type: 'Normal Monster', effect: false },
  { id: 29692206, name: 'Twin Long Rods #2', card_type: 'Normal Monster', effect: false },
  { id: 56789759, name: 'Tyhone #2', card_type: 'Normal Monster', effect: false }
].map(card => ({ ...card, type: card.card_type, first_tcg_date: '2002-09-16' }));

const root = path.resolve(__dirname, '..');

test('Spell Ruler: os seis passcodes bloqueados/ausentes estão no manifesto e no fallback do catálogo', () => {
  assert.deepEqual(SPELL_RULER_CATALOG_CARD_IDS, SPELL_RULER_CARDS.map(card => card.id));
  for (const card of SPELL_RULER_CARDS) {
    assert.ok(SPELL_RULER_CARD_NAMES.includes(card.name), `${card.name}: consta no set`);
    assert.equal(isAllowedSetCard(card, new Set(SPELL_RULER_CATALOG_CARD_IDS)), true, `${card.name}: importação por passcode confiável`);
    assert.equal(isClassicEligible(card), true, `${card.name}: data TCG dentro do corte clássico`);
    assert.equal(isApprovedGameCard(card), true, `${card.name}: elegível para o catálogo`);
  }

  const catalog = fs.readFileSync(path.join(root, 'src/services/game-catalog.service.js'), 'utf8');
  const {planRelease}=require('../engine/ocgcore/catalog');
  const candidates=SPELL_RULER_CARDS.map(c=>({...c,misc_info:[{tcg_date:c.first_tcg_date}]}));
  assert.deepEqual(planRelease(candidates,2002).accepted.map(x=>x.card.id),SPELL_RULER_CATALOG_CARD_IDS);
  assert.doesNotMatch(catalog,/getCardsByIds|UPDATE cards/i);
});

test('Spell Ruler: Rising Air Current, Flying Kamakiri #1 e Kotodama passam por ID oficial e whitelist', () => {
  for (const card of SPELL_RULER_CARDS.filter(item => item.effect)) {
    const definition = getEffectDefinition({ id: card.id, name: card.name });
    assert.equal(definition?.key, card.key, `${card.name}: definição por ID`);
    assert.equal(hasImplementedEffect(card), true, `${card.name}: handler implementado`);
    assert.equal(hasValidatedEffect(card), true, `${card.name}: teste comportamental aprovado`);
    assert.ok(CURATED_CARD_IDS.includes(card.id), `${card.name}: ID presente na whitelist`);
  }
});

test('Spell Ruler: Psychic Kappa, Twin Long Rods #2 e Tyhone #2 entram pela política de Monstro Normal clássico', () => {
  for (const card of SPELL_RULER_CARDS.filter(item => !item.effect)) {
    assert.equal(isNormalMonster(card), true, `${card.name}: Monstro Normal`);
    assert.equal(isVerifiedClassicNormalMonster(card), true, `${card.name}: data TCG verificada`);
    assert.equal(hasImplementedEffect(card), false, `${card.name}: não exige handler de efeito`);
    assert.equal(hasValidatedEffect(card), false, `${card.name}: não exige validação de efeito`);
    assert.equal(getEffectDefinition({ id: card.id, name: card.name }), null, `${card.name}: não deve ganhar efeito artificial`);
  }
});

test('Spell Ruler: Monstros Normais do manifesto não são liberados sem data TCG verificável', () => {
  for (const card of SPELL_RULER_CARDS.filter(item => !item.effect)) {
    assert.equal(isAllowedSetCard({ ...card, first_tcg_date: null }, new Set(SPELL_RULER_CATALOG_CARD_IDS)), true, `${card.name}: pertence ao set`);
    assert.equal(isApprovedGameCard({ ...card, first_tcg_date: null }), false, `${card.name}: nome/passcode não substituem a data TCG`);
  }
});

test('Spell Ruler: a loja completa a resposta parcial do cardset com os seis passcodes locais aprovados', () => {
  const shop = fs.readFileSync(path.join(root, 'src/services/shop.service.js'), 'utf8');
  assert.match(shop, /SPELL_RULER_CATALOG_CARD_IDS\.length/);
  assert.match(shop, /FROM cards WHERE is_in_game=TRUE AND id IN/);
  assert.match(shop, /candidatesById\.set\(Number\(row\.id\)/);
});

test('MetaDuel: a versão exibida no boot vem do package.json, sem número de versão fixo', () => {
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(server, /require\('\.\/package\.json'\)/);
  assert.match(server, /MetaDuel v\$\{APP_VERSION\} iniciado/);
  assert.doesNotMatch(server, /MetaDuel v0\.15\.\d+ iniciado/);
});
