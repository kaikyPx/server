'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { resolveSpecialSummonPositions } = require('./helpers/special-summon-position');
const { FIELD_SPELL_EFFECTS, EQUIP_SPELL_EFFECTS } = require('../src/game/legend-blue-eyes-pack');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasImplementedEffect, hasValidatedEffect } = require('../src/game/card-eligibility');
const { ALLOWED_CARD_NAMES, isAllowedSetName } = require('../src/game/available-card-pool');
const {
  SET_NAME, SET_SLUG, SPELL_RULER_CARD_NAMES, SPELL_RULER_RARITY_GROUPS,
  spellRulerRarity
} = require('../src/game/spell-ruler-pack');

function monster(id, name, opts = {}) {
  return {
    id, name, type: opts.type || 'Normal Monster', atk: opts.atk ?? 1200, def: opts.def ?? 900,
    level: opts.level ?? 4, race: opts.race || 'Warrior', attribute: opts.attribute || 'EARTH',
    ownerId: opts.ownerId ?? 11, instanceId: opts.instanceId || `srl-monster-${id}`,
    faceDown: Boolean(opts.faceDown), position: opts.position || 'attack', ...opts
  };
}
function spell(id, name, race = 'Normal') {
  return { id, name, type: 'Spell Card', atk: 0, def: 0, level: 0, race,
    description: '', ownerId: 11, instanceId: `srl-spell-${id}`, imageUrl: null };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(950000 + i, `Deck A ${i}`));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(960000 + i, `Deck B ${i}`));
  const game = createGame({ duelId: 30160, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  for (const id of game.playerOrder) {
    game.players[id].normalSummoned = false;
    game.players[id].hand = [];
    game.players[id].field.monsters = [null, null, null, null, null];
    game.players[id].field.spells = [null, null, null, null, null];
    game.players[id].field.fieldSpell = null;
  }
  return game;
}
function target(ownerId, slot, instanceId) { return { ownerId, zone: 'monster', slot, instanceId }; }
function activate(game, card, targetRef = null) {
  game.players[11].hand = [card];
  return applyAction(game, 11, {
    type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    ...(targetRef ? { target: targetRef } : {})
  });
}

const FIELD_FAMILY = [
  { id: 980001, key: 'gaia_power', name: 'Gaia Power', attribute: 'EARTH' },
  { id: 980002, key: 'luminous_spark', name: 'Luminous Spark', attribute: 'LIGHT' },
  { id: 980003, key: 'molten_destruction', name: 'Molten Destruction', attribute: 'FIRE' },
  { id: 45778932, key: 'rising_air_current', name: 'Rising Air Current', attribute: 'WIND' },
  { id: 980005, key: 'umiiruka', name: 'Umiiruka', attribute: 'WATER' },
  { id: 980006, key: 'mystic_plasma_zone', name: 'Mystic Plasma Zone', attribute: 'DARK' }
];
const EQUIP_FAMILY = [
  { id: 40619825, key: 'axe_of_despair', name: 'Axe of Despair', atk: 1000, def: 0 },
  { id: 981002, key: 'black_pendant', name: 'Black Pendant', atk: 500, def: 0 },
  { id: 38552107, key: 'horn_of_light', name: 'Horn of Light', atk: 0, def: 800 },
  { id: 981004, key: 'horn_of_the_unicorn', name: 'Horn of the Unicorn', atk: 700, def: 700 },
  { id: 99597615, key: 'malevolent_nuzzler', name: 'Malevolent Nuzzler', atk: 700, def: 0 }
];

test('Spell Ruler: manifesto preserva 104 nomes únicos, 105 impressões e o mapeamento de raridades', () => {
  assert.equal(SET_NAME, 'Spell Ruler');
  assert.equal(SET_SLUG, 'spell-ruler');
  assert.equal(SPELL_RULER_CARD_NAMES.length, 104);
  assert.equal(Object.values(SPELL_RULER_RARITY_GROUPS).reduce((sum, names) => sum + names.length, 0), 105);
  assert.equal(SPELL_RULER_RARITY_GROUPS['short print'].filter(name => name === 'Jigen Bakudan').length, 1);
  assert.equal(SPELL_RULER_RARITY_GROUPS['super short print'].filter(name => name === 'Jigen Bakudan').length, 1);
  assert.deepEqual(spellRulerRarity('Jigen Bakudan'), { sourceRarity: 'super short print', rarity: 'rare', weight: 180 });
  assert.equal(isAllowedSetName(SET_NAME), true);
  assert.ok(SPELL_RULER_CARD_NAMES.every(name => ALLOWED_CARD_NAMES.includes(name)));
});

test('Spell Ruler: as seis Magias de Campo concedem +500 ATK e -400 DEF apenas ao atributo correspondente', () => {
  for (const item of FIELD_FAMILY) {
    const definition = getEffectDefinition({ id: item.id, name: item.name });
    assert.equal(definition?.key, item.key);
    assert.ok(FIELD_SPELL_EFFECTS[item.key]);
    const candidate = { id: item.id, name: item.name, card_type: 'Spell Card', first_tcg_date: '2002-09-16' };
    assert.equal(hasImplementedEffect(candidate), true, `${item.name}: efeito principal implementado`);
    assert.equal(hasValidatedEffect(candidate), true, `${item.name}: validação integral`);
    assert.equal(isApprovedGameCard(candidate), true, `${item.name}: elegibilidade segue a cobertura integral`);

    const game = fixture();
    game.players[11].field.monsters[0] = monster(982000 + item.id, `Alvo ${item.attribute}`, {
      attribute: item.attribute, atk: 1200, def: 900, ownerId: 11
    });
    const wrongAttribute = item.attribute === 'DARK' ? 'LIGHT' : 'DARK';
    game.players[22].field.monsters[0] = monster(983000 + item.id, `Alvo incompatível ${wrongAttribute}`, {
      attribute: wrongAttribute, atk: 1400, def: 1100, ownerId: 22
    });
    const result = activate(game, spell(item.id, item.name, 'Field'));
    assert.equal(result.ok, true, `${item.name}: ${result.reason}`);
    const own = viewFor(game, 11).players['11'].field.monsters[0];
    const rival = viewFor(game, 11).players['22'].field.monsters[0];
    assert.equal(own.atk, 1700, `${item.name}: +500 ATK`);
    assert.equal(own.def, 500, `${item.name}: -400 DEF`);
    assert.equal(rival.atk, 1400, `${item.name}: não afeta outro atributo`);
    assert.equal(rival.def, 1100, `${item.name}: não reduz DEF de outro atributo`);
    assert.equal(game.players[11].field.fieldSpell?.name, item.name);
  }
});

test('Spell Ruler: equipamentos universais aplicam corretamente seus bônus de ATK e DEF', () => {
  for (const item of EQUIP_FAMILY) {
    const candidate = { id: item.id, name: item.name, card_type: 'Spell Card', first_tcg_date: '2002-09-16' };
    assert.equal(getEffectDefinition(candidate)?.key, item.key);
    assert.ok(EQUIP_SPELL_EFFECTS[item.key]);
    assert.equal(hasImplementedEffect(candidate), true, `${item.name}: efeito principal implementado`);
    const fullySupported = ['axe_of_despair', 'megamorph', 'black_pendant', 'horn_of_light', 'horn_of_the_unicorn', 'malevolent_nuzzler'].includes(item.key);
    assert.equal(hasValidatedEffect(candidate), fullySupported, `${item.name}: validação integral`);
    assert.equal(isApprovedGameCard(candidate), fullySupported, `${item.name}: elegibilidade segue a cobertura integral`);
    const game = fixture();
    const instanceId = `target-${item.key}`;
    game.players[11].field.monsters[0] = monster(984000 + item.id, `Alvo ${item.name}`, {
      ownerId: 11, instanceId, atk: 1200, def: 900
    });
    const result = activate(game, spell(item.id, item.name, 'Equip'), target(11, 0, instanceId));
    assert.equal(result.ok, true, `${item.name}: ${result.reason}`);
    const shown = viewFor(game, 11).players['11'].field.monsters[0];
    assert.equal(shown.atk, 1200 + item.atk, `${item.name}: ATK`);
    assert.equal(shown.def, 900 + item.def, `${item.name}: DEF`);
    const equipped = game.players[11].field.spells.find(card => card?.name === item.name);
    assert.equal(equipped?.equippedToInstanceId, instanceId);
  }
});

test('Spell Ruler: Black Pendant causa 500 de dano quando é enviado do campo ao Cemitério', () => {
  const game = fixture();
  const instanceId = 'black-pendant-target';
  game.players[11].field.monsters[0] = monster(984901, 'Black Pendant target', { ownerId: 11, instanceId });
  const pendant = spell(984902, 'Black Pendant', 'Equip');
  assert.equal(activate(game, pendant, target(11, 0, instanceId)).ok, true);
  const equipped = game.players[11].field.spells.find(card => card?.name === 'Black Pendant');
  assert.ok(equipped);
  const mst = spell(984903, 'Mystical Space Typhoon');
  game.players[11].hand = [mst];
  const destroyed = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 11, zone: 'spell', slot: game.players[11].field.spells.indexOf(equipped), instanceId: equipped.instanceId } });
  assert.equal(destroyed.ok, true, destroyed.reason);
  assert.equal(game.players[22].lifePoints, 7500);
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === pendant.instanceId));
});

test('Spell Ruler: Horn of the Unicorn retorna ao topo do Deck quando deixa o campo', () => {
  const game = fixture();
  const instanceId = 'horn-unicorn-target';
  game.players[11].field.monsters[0] = monster(984911, 'Horn target', { ownerId: 11, instanceId });
  const horn = spell(984912, 'Horn of the Unicorn', 'Equip');
  assert.equal(activate(game, horn, target(11, 0, instanceId)).ok, true);
  const equipped = game.players[11].field.spells.find(card => card?.name === 'Horn of the Unicorn');
  const mst = spell(984913, 'Mystical Space Typhoon');
  game.players[11].hand = [mst];
  const destroyed = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 11, zone: 'spell', slot: game.players[11].field.spells.indexOf(equipped), instanceId: equipped.instanceId } });
  assert.equal(destroyed.ok, true, destroyed.reason);
  assert.equal(game.players[11].deck.at(-1).instanceId, horn.instanceId, 'a carta fica no topo do Deck do dono');
  assert.equal(game.players[11].graveyard.some(card => card.instanceId === horn.instanceId), false);
});

test('Spell Ruler: Megamorph dobra o ATK quando seus LP são menores e reduz pela metade caso contrário', () => {
  for (const scenario of [
    { ownLp: 7000, rivalLp: 8000, expectedAtk: 2400 },
    { ownLp: 8000, rivalLp: 7000, expectedAtk: 600 }
  ]) {
    const game = fixture();
    game.players[11].lifePoints = scenario.ownLp;
    game.players[22].lifePoints = scenario.rivalLp;
    const instanceId = `megamorph-${scenario.expectedAtk}`;
    game.players[11].field.monsters[0] = monster(985000 + scenario.expectedAtk, 'Megamorph target', {
      ownerId: 11, instanceId, atk: 1200, def: 900
    });
    const result = activate(game, spell(981006, 'Megamorph', 'Equip'), target(11, 0, instanceId));
    assert.equal(result.ok, true, result.reason);
    assert.equal(viewFor(game, 11).players['11'].field.monsters[0].atk, scenario.expectedAtk);
  }
});

test('Spell Ruler: Rush Recklessly aumenta ATK em 700 até o fim do turno', () => {
  const game = fixture();
  const instanceId = 'rush-target';
  game.players[11].field.monsters[0] = monster(986001, 'Rush target', { ownerId: 11, instanceId, atk: 1200, def: 900 });
  const card = spell(986002, 'Rush Recklessly');
  const candidate = { id: card.id, name: card.name, card_type: 'Spell Card', first_tcg_date: '2002-09-16' };
  assert.equal(hasValidatedEffect(candidate), true);
  assert.equal(isApprovedGameCard(candidate), true);
  const result = activate(game, card, target(11, 0, instanceId));
  assert.equal(result.ok, true, result.reason);
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].atk, 1900);
  assert.equal(game.players[11].field.monsters[0].temporaryStatsUntilTurn, game.turn);
});

test('Spell Ruler: Chorus of Sanctuary aumenta a DEF dos monstros face-up até o fim do turno', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(987001, 'Face-up one', { atk: 1200, def: 900 });
  game.players[11].field.monsters[1] = monster(987002, 'Face-up two', { atk: 800, def: 1500 });
  game.players[11].field.monsters[2] = monster(987003, 'Face-down', { atk: 1000, def: 1000, faceDown: true, position: 'defense' });
  const card = spell(987004, 'Chorus of Sanctuary');
  const candidate = { id: card.id, name: card.name, card_type: 'Spell Card', first_tcg_date: '2002-09-16' };
  assert.equal(hasValidatedEffect(candidate), true);
  assert.equal(isApprovedGameCard(candidate), true);
  const result = activate(game, card);
  assert.equal(result.ok, true, result.reason);
  const shown = viewFor(game, 11).players['11'].field.monsters;
  assert.equal(shown[0].def, 1400);
  assert.equal(shown[1].def, 2000);
  assert.equal(shown[2].def, 1000, 'monstro virado para baixo não recebe bônus antes de ser revelado');
});

test('Spell Ruler: Maha Vailo ganha 500 ATK por Magia de Equipamento anexada', () => {
  const game = fixture();
  const instanceId = 'maha-vailo-target';
  game.players[11].field.monsters[0] = monster(988001, 'Maha Vailo', {
    type: 'Effect Monster', ownerId: 11, instanceId, atk: 1550, def: 1400
  });
  const mahaCandidate = { id: 988001, name: 'Maha Vailo', card_type: 'Effect Monster', first_tcg_date: '2002-09-16' };
  assert.equal(hasValidatedEffect(mahaCandidate), true);
  assert.equal(isApprovedGameCard(mahaCandidate), true);
  const axe = spell(988002, 'Axe of Despair', 'Equip');
  const result = activate(game, axe, target(11, 0, instanceId));
  assert.equal(result.ok, true, result.reason);
  const shown = viewFor(game, 11).players['11'].field.monsters[0];
  assert.equal(shown.atk, 3050, '1550 originais +1000 do Machado +500 de Maha Vailo');
});

function placeFaceDownMonster(game, ownerId, id, name, opts = {}) {
  const owner = game.players[Number(ownerId)];
  const slot = owner.field.monsters.findIndex(item => item === null);
  const card = monster(id, name, {
    type: 'Effect Monster', ownerId: Number(ownerId), faceDown: true, position: 'defense',
    summonedThisTurn: false, setTurn: Number(game.turn) - 1, instanceId: 'flip-' + id + '-' + ownerId, ...opts
  });
  owner.field.monsters[slot] = card;
  return { card, slot };
}

function flipMonster(game, ownerId, slot) {
  return applyAction(game, Number(ownerId), { type: 'FLIP_SUMMON', slot });
}

test('Spell Ruler: Cyber Jar destrói todos os monstros, revela até cinco cartas de cada Deck e distribui monstros de Nível 4 ou menos', () => {
  const game = fixture();
  const { card: jar, slot } = placeFaceDownMonster(game, 11, 34124316, 'Cyber Jar', { level: 3, def: 900 });
  game.players[11].field.monsters[1] = monster(989101, 'Own field monster', { ownerId: 11 });
  game.players[22].field.monsters[0] = monster(989102, 'Rival field monster', { ownerId: 22 });
  game.players[11].deck = [
    spell(989110, 'Own Spell A'), monster(989111, 'Own Level 5', { ownerId: 11, level: 5 }),
    monster(989112, 'Own Level 3', { ownerId: 11, level: 3 }), spell(989113, 'Own Spell B'),
    monster(989114, 'Own Level 4', { ownerId: 11, level: 4 })
  ];
  game.players[22].deck = [
    spell(989120, 'Rival Spell A'), monster(989121, 'Rival Level 6', { ownerId: 22, level: 6 }),
    monster(989122, 'Rival Level 2', { ownerId: 22, level: 2 }), spell(989123, 'Rival Spell B'),
    monster(989124, 'Rival Level 4', { ownerId: 22, level: 4 })
  ];
  for (const [id, name] of [[34124316, 'Cyber Jar']]) {
    const candidate = { id, name, card_type: 'Effect Monster', first_tcg_date: '2002-09-16' };
    assert.equal(getEffectDefinition(candidate)?.key, 'cyber_jar');
    assert.equal(hasImplementedEffect(candidate), true);
    assert.equal(hasValidatedEffect(candidate), true);
    assert.equal(isApprovedGameCard(candidate), true);
  }
  const result = flipMonster(game, 11, slot);
  assert.equal(result.ok, true, result.reason);
  resolveSpecialSummonPositions(game, applyAction);
  assert.ok(game.players[11].graveyard.some(item => item.instanceId === jar.instanceId), 'Cyber Jar vai ao Cemitério após resolver');
  assert.equal(game.players[11].graveyard.some(item => item.name === 'Own field monster'), true);
  assert.equal(game.players[22].graveyard.some(item => item.name === 'Rival field monster'), true);
  assert.ok(game.players[11].field.monsters.some(item => item?.name === 'Own Level 3' && item.position === 'attack' && !item.faceDown));
  assert.ok(game.players[11].field.monsters.some(item => item?.name === 'Own Level 4' && item.position === 'attack' && !item.faceDown));
  assert.ok(game.players[22].field.monsters.some(item => item?.name === 'Rival Level 2' && !item.faceDown));
  assert.ok(game.players[22].field.monsters.some(item => item?.name === 'Rival Level 4' && !item.faceDown));
  assert.deepEqual(game.players[11].hand.map(item => item.name).sort(), ['Own Level 5', 'Own Spell A', 'Own Spell B'].sort());
  assert.deepEqual(game.players[22].hand.map(item => item.name).sort(), ['Rival Level 6', 'Rival Spell A', 'Rival Spell B'].sort());
  assert.ok(game.log.some(item => item.message.includes('Cyber Jar: destruiu 3 monstro(s)')));
});

test("Spell Ruler: Hiro's Shadow Scout faz o oponente comprar três cartas, revela-as e envia todas as Magias ao Cemitério", () => {
  const game = fixture();
  const { slot } = placeFaceDownMonster(game, 11, 81863068, "Hiro's Shadow Scout", { level: 2 });
  game.players[22].deck = [
    { ...spell(989201, 'Revealed Spell', 'Normal'), ownerId: 22 },
    monster(989202, 'Revealed Monster', { ownerId: 22 }),
    { id: 989203, name: 'Revealed Trap', type: 'Trap Card', race: 'Normal', ownerId: 22, instanceId: 'hiro-trap' }
  ];
  const candidate = { id: 81863068, name: "Hiro's Shadow Scout", card_type: 'Effect Monster', first_tcg_date: '2002-09-16' };
  assert.equal(hasValidatedEffect(candidate), true);
  assert.equal(isApprovedGameCard(candidate), true);
  const result = flipMonster(game, 11, slot);
  assert.equal(result.ok, true, result.reason);
  assert.deepEqual(game.players[22].hand.map(item => item.name).sort(), ['Revealed Monster', 'Revealed Trap'].sort());
  assert.ok(game.players[22].graveyard.some(item => item.name === 'Revealed Spell'));
  assert.equal(game.players[22].deck.length, 0);
  assert.ok(game.log.some(item => item.message.includes('ambos revelaram: [Revealed Trap, Revealed Monster, Revealed Spell]')));
});

test('Spell Ruler: Weather Report destrói Espadas da Luz Reveladora do oponente e concede uma segunda Fase de Batalha', () => {
  const game = fixture();
  const { slot } = placeFaceDownMonster(game, 11, 37243151, 'Weather Report', { level: 4 });
  game.players[22].field.spells[0] = { ...spell(72302403, 'Swords of Revealing Light'), faceDown: false, activated: true };
  game.players[22].field.spells[1] = { ...spell(72302403, 'Swords of Revealing Light'), faceDown: true, activated: false };
  const candidate = { id: 37243151, name: 'Weather Report', card_type: 'Effect Monster', first_tcg_date: '2002-09-16' };
  assert.equal(hasValidatedEffect(candidate), true);
  assert.equal(isApprovedGameCard(candidate), true);
  const result = flipMonster(game, 11, slot);
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].field.spells[0], null, 'Espadas face-up destruída');
  assert.equal(game.players[22].field.spells[1]?.faceDown, true, 'Magia colocada não é afetada');
  assert.deepEqual(game.extraBattlePhase, { playerId: 11, turn: 2, used: false, sourceCard: { id: 37243151, name: 'Weather Report' } });
  assert.equal(applyAction(game, 11, { type: 'ADVANCE_PHASE' }).ok, true);
  assert.equal(game.phase, 'BATTLE');
  assert.equal(applyAction(game, 11, { type: 'ADVANCE_PHASE' }).ok, true);
  assert.equal(game.phase, 'MAIN2');
  const extra = applyAction(game, 11, { type: 'ADVANCE_PHASE' });
  assert.equal(extra.ok, true, extra.reason);
  assert.equal(game.phase, 'BATTLE');
  assert.equal(game.extraBattlePhase.used, true);
  assert.equal(applyAction(game, 11, { type: 'ADVANCE_PHASE' }).ok, true);
  assert.equal(game.phase, 'MAIN2');
  const repeated = applyAction(game, 11, { type: 'SELECT_PHASE', phase: 'BATTLE' });
  assert.equal(repeated.ok, false, 'não pode ganhar uma terceira Fase de Batalha');
});

test('Spell Ruler: Invader of the Throne troca o controle com um monstro adversário escolhido', () => {
  const game = fixture();
  const { card: invader, slot } = placeFaceDownMonster(game, 11, 13532663, 'Invader of the Throne', { level: 4, def: 1350 });
  const targetCard = monster(989301, 'Opponent target', { ownerId: 22, instanceId: 'invader-target' });
  game.players[22].field.monsters[2] = targetCard;
  const candidate = { id: 13532663, name: 'Invader of the Throne', card_type: 'Effect Monster', first_tcg_date: '2002-09-16' };
  assert.equal(hasValidatedEffect(candidate), true);
  assert.equal(isApprovedGameCard(candidate), true);
  const result = flipMonster(game, 11, slot);
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.pendingChoice?.type, 'invader_of_the_throne_target');
  assert.equal(game.pendingChoice.candidates.length, 1);
  assert.equal(game.pendingChoice.candidates[0].ownerId, 22, 'a escolha só inclui monstros do oponente');
  const choiceId = game.pendingChoice.candidates[0].choiceId;
  const resolved = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId });
  assert.equal(resolved.ok, true, resolved.reason);
  assert.equal(game.players[11].field.monsters[0].instanceId, targetCard.instanceId);
  assert.equal(game.players[22].field.monsters[2].instanceId, invader.instanceId);
  assert.equal(game.players[22].field.monsters[2].ownerId, 11, 'a propriedade da carta não muda junto com o controle');
  assert.equal(game.pendingChoice, null);
});

test('Spell Ruler: Invader of the Throne não troca controle quando seu Efeito de Virar ocorre na Fase de Batalha', () => {
  const game = fixture();
  game.activePlayerId = 22;
  game.phase = 'BATTLE';
  const { card: invader } = placeFaceDownMonster(game, 11, 13532663, 'Invader of the Throne', { level: 4, def: 2000 });
  game.players[22].field.monsters[0] = monster(989302, 'Weak attacker', { ownerId: 22, atk: 500, def: 1000 });
  const result = applyAction(game, 22, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.phase, 'BATTLE');
  assert.equal(game.players[11].field.monsters[0].instanceId, invader.instanceId);
  assert.equal(game.players[11].field.monsters[0].faceDown, false, 'o monstro foi revelado pela batalha');
  assert.equal(game.pendingChoice, null, 'o alvo não é solicitado durante a Fase de Batalha');
  assert.ok(game.log.some(item => /não pode ser ativado durante a Fase de Batalha/.test(item.message)));
});

test('Spell Ruler: Spear Cretin revive 1 monstro de cada Cemitério quando vai ao Cemitério depois de ser virado', () => {
  const game = fixture();
  const { card: spear, slot } = placeFaceDownMonster(game, 11, 58551308, 'Spear Cretin', { level: 2, def: 500 });
  const ownGraveMonster = monster(989401, 'Own Grave Monster', { ownerId: 11, instanceId: 'spear-own-grave' });
  const rivalGraveMonster = monster(989403, 'Rival Grave Monster', { ownerId: 22, instanceId: 'spear-rival-grave' });
  game.players[11].graveyard.push(ownGraveMonster);
  game.players[22].graveyard.push(rivalGraveMonster);
  const candidate = { id: 58551308, name: 'Spear Cretin', card_type: 'Effect Monster', first_tcg_date: '2002-09-16' };
  assert.equal(hasValidatedEffect(candidate), true);
  assert.equal(isApprovedGameCard(candidate), true);
  const flipped = flipMonster(game, 11, slot);
  assert.equal(flipped.ok, true, flipped.reason);
  assert.equal(game.players[11].field.monsters[0].spearCretinWasFlipped, true);
  const darkHole = spell(989402, 'Dark Hole');
  const destroyed = activate(game, darkHole);
  assert.equal(destroyed.ok, true, destroyed.reason);
  assert.ok(game.players[11].graveyard.some(item => item.instanceId === spear.instanceId));
  assert.equal(game.pendingChoice?.type, 'spear_cretin_target');
  assert.equal(game.pendingChoice.playerId, 11, 'o jogador do turno escolhe primeiro');
  const option = game.pendingChoice.candidates.find(item => item.card.instanceId === ownGraveMonster.instanceId);
  assert.ok(option);
  const resolved = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: option.choiceId });
  assert.equal(resolved.ok, true, resolved.reason);
  const revived = game.players[11].field.monsters.find(item => item?.instanceId === ownGraveMonster.instanceId);
  assert.ok(revived);
  assert.equal(revived.position, 'defense');
  assert.equal(revived.faceDown, true);
  assert.equal(revived.ownerId, 11);
  assert.equal(game.pendingChoice?.type, 'spear_cretin_target');
  assert.equal(game.pendingChoice.playerId, 22, 'o segundo duelista escolhe uma carta do próprio Cemitério');
  const rivalOption = game.pendingChoice.candidates.find(item => item.card.instanceId === rivalGraveMonster.instanceId);
  assert.ok(rivalOption);
  const rivalResolved = applyAction(game, 22, { type: 'RESOLVE_PENDING_CHOICE', choiceId: rivalOption.choiceId });
  assert.equal(rivalResolved.ok, true, rivalResolved.reason);
  const rivalRevived = game.players[22].field.monsters.find(item => item?.instanceId === rivalGraveMonster.instanceId);
  assert.ok(rivalRevived);
  assert.equal(rivalRevived.position, 'defense');
  assert.equal(rivalRevived.faceDown, true);
  assert.equal(game.pendingChoice, null);
});

test('Spell Ruler: Spear Cretin não ativa se for enviado ao Cemitério sem ter sido virado', () => {
  const game = fixture();
  placeFaceDownMonster(game, 11, 58551308, 'Spear Cretin', { level: 2, def: 500 });
  game.players[11].graveyard.push(monster(989411, 'Own Grave Monster', { ownerId: 11 }));
  const destroyed = activate(game, spell(989412, 'Dark Hole'));
  assert.equal(destroyed.ok, true, destroyed.reason);
  assert.equal(game.pendingChoice, null);
  assert.equal(game.pendingTriggers.some(item => item.type === 'spear_cretin'), false);
});

test('Spell Ruler: Weather Report ativado no turno adversário concede a segunda Fase de Batalha no próximo turno do controlador', () => {
  const game = fixture();
  game.activePlayerId = 22;
  game.phase = 'BATTLE';
  const { card: weather } = placeFaceDownMonster(game, 11, 37243151, 'Weather Report', { level: 4, def: 2000 });
  game.players[22].field.monsters[0] = monster(989501, 'Opponent weak attacker', { ownerId: 22, atk: 500, def: 500 });
  game.players[22].field.spells[0] = { ...spell(72302403, 'Swords of Revealing Light'), ownerId: 22, faceDown: false, activated: true };
  const attacked = applyAction(game, 22, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(attacked.ok, true, attacked.reason);
  assert.equal(game.players[11].field.monsters[0].instanceId, weather.instanceId);
  assert.equal(game.players[11].field.monsters[0].faceDown, false);
  assert.equal(game.players[22].field.spells[0], null);
  assert.deepEqual(game.extraBattlePhase, { playerId: 11, turn: 3, used: false, sourceCard: { id: 37243151, name: 'Weather Report' } });
  assert.equal(applyAction(game, 22, { type: 'ADVANCE_PHASE' }).ok, true);
  assert.equal(game.phase, 'MAIN2');
  const end = applyAction(game, 22, { type: 'ADVANCE_PHASE' });
  assert.equal(end.ok, true, end.reason);
  assert.equal(game.turn, 3);
  assert.equal(game.activePlayerId, 11);
  assert.equal(game.extraBattlePhase?.turn, 3, 'o direito à Fase de Batalha adicional sobrevive à troca de turno');
  assert.equal(applyAction(game, 11, { type: 'ADVANCE_PHASE' }).ok, true);
  assert.equal(game.phase, 'BATTLE');
  assert.equal(applyAction(game, 11, { type: 'ADVANCE_PHASE' }).ok, true);
  assert.equal(game.phase, 'MAIN2');
  const extra = applyAction(game, 11, { type: 'ADVANCE_PHASE' });
  assert.equal(extra.ok, true, extra.reason);
  assert.equal(game.phase, 'BATTLE');
  assert.equal(game.extraBattlePhase.used, true);
});
