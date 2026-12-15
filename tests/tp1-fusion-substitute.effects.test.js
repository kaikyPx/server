'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction } = require('../src/game/duel.engine');
const { validateFusionMaterials, isFusionMaterialSubstitute } = require('../src/game/summon.rules');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const { CURATED_CARD_IDS } = require('../src/game/card-pool');

const FAMILY = [
  { id: 53493204, key: 'goddess_with_the_third_eye', name: 'Goddess with the Third Eye' },
  { id: 99426834, key: 'beastking_of_the_swamps', name: 'Beastking of the Swamps' },
  { id: 50259460, key: 'versago_the_destroyer', name: 'Versago the Destroyer' }
];

function card(id, name, type = 'Effect Monster', opts = {}) {
  return {
    id, name, type, card_type: type,
    atk: opts.atk ?? 1000, def: opts.def ?? 1000, level: opts.level ?? 4,
    race: opts.race || 'Warrior', attribute: opts.attribute || 'LIGHT',
    description: opts.description || '', imageUrl: null, first_tcg_date: '2002-09-01', ...opts
  };
}
function polymerization() {
  return card(24094653, 'Polymerization', 'Spell Card', { level: 0, atk: 0, def: 0,
    description: 'Fusion Summon 1 Fusion Monster from your Extra Deck, using monsters from your hand or field as Fusion Material.' });
}
function fixture() {
  return createGame({ duelId: 146061, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' },
    deck1: Array.from({ length: 40 }, (_, i) => card(961000 + i, `Deck A ${i}`, 'Normal Monster')),
    deck2: Array.from({ length: 40 }, (_, i) => card(962000 + i, `Deck B ${i}`, 'Normal Monster')) });
}
function thousandDragon() {
  return card(41462083, 'Thousand Dragon', 'Fusion Monster', { level: 7, atk: 2400, def: 2000,
    description: '"Time Wizard" + "Baby Dragon"' });
}

 test('TP1: os três substitutos de material de Fusão têm efeito validado e IDs aprovados', () => {
  for (const item of FAMILY) {
    const candidate = card(item.id, item.name, 'Effect Monster', { first_tcg_date: '2002-09-01' });
    assert.equal(getEffectDefinition(candidate)?.key, item.key, `${item.name}: definição de efeito`);
    assert.equal(hasValidatedEffect(candidate), true, `${item.name}: efeito validado`);
    assert.equal(isApprovedGameCard(candidate), true, `${item.name}: elegível para o jogo`);
    assert.ok(CURATED_CARD_IDS.includes(item.id), `${item.name}: ID na whitelist`);
    assert.equal(isFusionMaterialSubstitute(candidate), true, `${item.name}: substituto reconhecido pelo motor`);
  }
});

test('TP1: os três substitutos de material de Fusão podem substituir apenas um material nomeado em uma Invocação-Fusão real', () => {
  for (const item of FAMILY) {
    const game = fixture();
    const p = game.players[11];
    p.extraDeck = [thousandDragon()];
    p.hand = [polymerization(), card(71625222, 'Time Wizard'), card(item.id, item.name)];
    const result = applyAction(game, 11, {
      type: 'FUSION_SUMMON', extraIndex: 0, fusionSpellHandIndex: 0,
      materials: [{ source: 'hand', index: 1 }, { source: 'hand', index: 2 }], position: 'attack'
    });
    assert.equal(result.ok, true, `${item.name}: ${result.reason}`);
    assert.equal(p.extraDeck.length, 0, `${item.name}: Fusão sai do Extra Deck`);
    assert.equal(p.field.monsters.find(Boolean)?.id, 41462083, `${item.name}: Thousand Dragon é Invocado`);
    assert.equal(p.graveyard.length, 3, `${item.name}: Polimerização e os dois materiais vão ao Cemitério`);
    assert.ok(p.graveyard.some(entry => entry.id === item.id), `${item.name}: foi usado como material`);
  }
});

test('TP1: substituição rejeita materiais restantes incorretos e dois substitutos juntos', () => {
  const fusion = thousandDragon();
  for (const item of FAMILY) {
    assert.equal(validateFusionMaterials(fusion, [card(71625222, 'Time Wizard'), card(item.id, item.name)]).ok, true,
      `${item.name}: aceita Time Wizard mais substituto`);
    assert.equal(validateFusionMaterials(fusion, [card(980000, 'Monstro errado'), card(item.id, item.name)]).ok, false,
      `${item.name}: não compensa material restante incorreto`);
  }
  assert.equal(validateFusionMaterials(fusion, [card(FAMILY[0].id, FAMILY[0].name), card(FAMILY[1].id, FAMILY[1].name)]).ok, false,
    'dois monstros substitutos não podem substituir ambos os materiais exigidos');
});

test('TP1: um substituto não pode substituir outro monstro substituto nomeado pela receita', () => {
  const fusion = card(969999, 'Fusion de teste', 'Fusion Monster', {
    description: '"Goddess with the Third Eye" + "Time Wizard"'
  });
  const result = validateFusionMaterials(fusion, [card(99426834, 'Beastking of the Swamps'), card(71625222, 'Time Wizard')]);
  assert.equal(result.ok, false, 'Beastking não substitui Goddess with the Third Eye quando esta é exigida pelo nome');
});
