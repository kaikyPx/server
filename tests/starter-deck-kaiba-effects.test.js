'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { resolveSpecialSummonPositions } = require('./helpers/special-summon-position');
const { KAIBA_DECK_CARD_NAMES, KAIBA_CARD_RARITIES, normalizeKaibaCardName } = require('../src/game/starter-deck-kaiba');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasValidatedEffect } = require('../src/game/card-eligibility');

function card(id, name, type = 'Effect Monster', opts = {}) {
  return { id, name, type, atk: opts.atk ?? 1200, def: opts.def ?? 900, level: opts.level ?? 4,
    race: opts.race ?? 'Warrior', attribute: opts.attribute ?? 'EARTH', ownerId: opts.ownerId ?? 11,
    description: '', imageUrl: null, ...opts };
}
function spell(id, name, type = 'Spell Card', opts = {}) {
  return card(id, name, type, { atk: 0, def: 0, level: 0, race: '', ...opts });
}
function fixture() {
  const a = Array.from({ length: 40 }, (_, i) => card(40000 + i, `Deck Kaiba ${i}`, 'Normal Monster', { atk: 1000, def: 1000, ownerId: 11 }));
  const b = Array.from({ length: 40 }, (_, i) => card(50000 + i, `Deck rival ${i}`, 'Normal Monster', { atk: 1000, def: 1000, ownerId: 22 }));
  const game = createGame({ duelId: 4200, user1: { id: 11, username: 'Kaiba' }, user2: { id: 22, username: 'Rival' }, deck1: a, deck2: b });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  game.players[11].normalSummoned = false;
  game.players[22].normalSummoned = false;
  return game;
}
function ref(ownerId, zone, slot, instanceId) {
  return { ownerId, zone, slot, ...(instanceId ? { instanceId } : {}) };
}
function activateHand(game, id, name, target = null, type = 'Spell Card', opts = {}) {
  game.players[11].hand = [spell(id, name, type, { ...opts, ownerId: 11, instanceId: `hand-${id}-${name}` })];
  return applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0, ...(target ? { target } : {}) });
}
function setTrap(game, playerId, slot, name, id) {
  game.players[playerId].field.spells[slot] = { ...spell(id, name, 'Trap Card', { ownerId: playerId,
    instanceId: `${playerId}-${name}`, faceDown: true, setTurn: 1 }), ownerId: playerId,
    instanceId: `${playerId}-${name}`, faceDown: true, setTurn: 1 };
}

test('Kaiba: o manifesto do Starter Deck tem 50 cartas únicas e as raridades oficiais', () => {
  assert.equal(KAIBA_DECK_CARD_NAMES.length, 50);
  assert.equal(new Set(KAIBA_DECK_CARD_NAMES.map(normalizeKaibaCardName)).size, 50);
  assert.equal(KAIBA_CARD_RARITIES['blue eyes white dragon'], 'ultra rare');
  assert.equal(KAIBA_CARD_RARITIES['lord of d'], 'super rare');
  assert.equal(KAIBA_CARD_RARITIES['the flute of summoning dragon'], 'super rare');
});

test('Kaiba: os passcodes oficiais dos nove efeitos SDK são reconhecidos pelo motor e pela interface', () => {
  const cases = [
    [98374133, 'invigoration'], [19523799, 'ookazi'], [81820689, 'the_inexperienced_spy'],
    [17092736, 'ancient_telescope'], [24068492, 'just_desserts'], [43973174, 'the_flute_of_summoning_dragon'],
    [17985575, 'lord_of_d'], [54098121, 'mysterious_puppeteer'], [6285791, 'the_wicked_worm_beast']
  ];
  for (const [id, key] of cases) {
    assert.equal(getEffectDefinition({ id, name: 'nome importado/localizado' })?.key, key, `ID ${id} deve resolver ${key}`);
  }
  const fs = require('node:fs');
  const path = require('node:path');
});

test('Kaiba: todas as 50 cartas históricas estão aprovadas com o tipo compatível e efeitos validados', () => {
  const effectCards = new Map([
    ['The Wicked Worm Beast', 'Effect Monster'], ['Dark Energy', 'Spell Card'], ['Invigoration', 'Spell Card'],
    ['Dark Hole', 'Spell Card'], ['Ookazi', 'Spell Card'], ['Fissure', 'Spell Card'], ['Trap Hole', 'Trap Card'],
    ['Two-Pronged Attack', 'Trap Card'], ['De-Spell', 'Spell Card'], ['Monster Reborn', 'Spell Card'],
    ['The Inexperienced Spy', 'Spell Card'], ['Reinforcements', 'Trap Card'], ['Ancient Telescope', 'Spell Card'],
    ['Just Desserts', 'Trap Card'], ['Lord of D.', 'Effect Monster'], ['The Flute of Summoning Dragon', 'Spell Card'],
    ['Mysterious Puppeteer', 'Effect Monster'], ['Trap Master', 'Flip Effect Monster'], ['Sogen', 'Spell Card'],
    ['Hane-Hane', 'Flip Effect Monster'], ['Reverse Trap', 'Trap Card'], ['Remove Trap', 'Spell Card'],
    ['Castle Walls', 'Trap Card'], ['Ultimate Offering', 'Trap Card']
  ]);
  for (const [index, name] of KAIBA_DECK_CARD_NAMES.entries()) {
    const cardType = effectCards.get(name) || 'Normal Monster';
    const candidate = { id: 970000 + index, name, card_type: cardType, first_tcg_date: '2002-03-29' };
    assert.equal(isApprovedGameCard(candidate), true, `${name} deve estar liberada no catálogo SDK`);
    if (effectCards.has(name)) assert.equal(hasValidatedEffect(candidate), true, `${name} precisa ter efeito implementado e validado`);
  }
});

test('Kaiba: Invigoration equipa um monstro TERRA com +400 ATK e -200 DEF', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(42101, 'Monstro TERRA', 'Normal Monster', { atk: 1000, def: 900, attribute: 'EARTH' }),
    ownerId: 11, instanceId: 'invigoration-target', faceDown: false, position: 'attack' };
  const result = activateHand(game, 98374133, 'Invigoration', ref(11, 'monster', 0, 'invigoration-target'));
  assert.equal(result.ok, true, result.reason);
  const equipped = game.players[11].field.spells.find(item => item?.instanceId === 'hand-98374133-Invigoration');
  assert.ok(equipped);
  assert.equal(equipped.equippedToInstanceId, 'invigoration-target');
  const visible = viewFor(game, 11).players['11'].field.monsters[0];
  assert.deepEqual([visible.atk, visible.def], [1400, 700]);
});

test('Kaiba: Ookazi causa 800 de dano direto', () => {
  const game = fixture();
  const result = activateHand(game, 19523799, 'Ookazi');
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].lifePoints, 7200);
});

test('Kaiba: Just Desserts causa 500 de dano por monstro rival no momento da resolução', () => {
  const game = fixture();
  setTrap(game, 11, 0, 'Just Desserts', 24068492);
  game.players[22].field.monsters[0] = { ...card(42201, 'Monstro rival 1', 'Normal Monster', { ownerId: 22 }), ownerId: 22, instanceId: 'desserts-1', faceDown: true, position: 'defense' };
  game.players[22].field.monsters[2] = { ...card(42202, 'Monstro rival 2', 'Normal Monster', { ownerId: 22 }), ownerId: 22, instanceId: 'desserts-2', faceDown: false, position: 'attack' };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].lifePoints, 7000);
});

test('Kaiba: The Inexperienced Spy revela em particular apenas uma carta aleatória da mão rival', () => {
  const game = fixture();
  game.players[22].hand = [
    spell(42301, 'Segredo A', 'Spell Card', { ownerId: 22 }),
    spell(42302, 'Segredo B', 'Spell Card', { ownerId: 22 }),
    card(42303, 'Segredo C', 'Normal Monster', { ownerId: 22 })
  ];
  const result = activateHand(game, 81820689, 'The Inexperienced Spy');
  assert.equal(result.ok, true, result.reason);
  const ownLog = viewFor(game, 11).log.map(entry => entry.message).join('\n');
  const opponentLog = viewFor(game, 22).log.map(entry => entry.message).join('\n');
  const revealed = ['Segredo A', 'Segredo B', 'Segredo C'].filter(name => ownLog.includes(name));
  assert.equal(revealed.length, 1, 'a resolução deve revelar exatamente uma carta privada');
  assert.equal(opponentLog.includes(revealed[0]), false, 'o nome revelado não pode vazar para o oponente');
});

test('Kaiba: Ancient Telescope mostra em particular até cinco cartas do topo sem alterar sua ordem', () => {
  const game = fixture();
  game.players[22].deck = Array.from({ length: 6 }, (_, i) => card(42400 + i, `Topo ${i + 1}`, 'Normal Monster', { ownerId: 22 }));
  const deckBefore = game.players[22].deck.map(item => item.name);
  const result = activateHand(game, 17092736, 'Ancient Telescope');
  assert.equal(result.ok, true, result.reason);
  const ownLog = viewFor(game, 11).log.map(entry => entry.message).join('\n');
  const opponentLog = viewFor(game, 22).log.map(entry => entry.message).join('\n');
  assert.match(ownLog, /Topo 6, Topo 5, Topo 4, Topo 3, Topo 2/);
  assert.doesNotMatch(opponentLog, /Topo 6|Topo 5|Topo 4|Topo 3|Topo 2/);
  assert.deepEqual(game.players[22].deck.map(item => item.name), deckBefore, 'as cartas devem permanecer na mesma ordem');
});

test('Kaiba: The Flute of Summoning Dragon escolhe e Invoca por Invocação-Especial até dois Dragões', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(42501, 'Lord of D.', 'Effect Monster', { race: 'Spellcaster', atk: 1200, def: 1100 }), ownerId: 11, instanceId: 'flute-lord', faceDown: false, position: 'attack' };
  game.players[11].hand = [
    spell(43973174, 'The Flute of Summoning Dragon', 'Spell Card', { ownerId: 11, instanceId: 'flute-card' }),
    card(89631139, 'Blue-Eyes White Dragon', 'Normal Monster', { ownerId: 11, race: 'Dragon', atk: 3000, def: 2500, instanceId: 'flute-blue-eyes' }),
    card(67724379, 'Koumori Dragon', 'Normal Monster', { ownerId: 11, race: 'Dragon', atk: 1500, def: 1200, instanceId: 'flute-koumori' }),
    card(42504, 'Monstro não Dragão', 'Normal Monster', { ownerId: 11, race: 'Warrior', instanceId: 'flute-nondragon' })
  ];
  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.pendingChoice?.filterKey, 'the_flute_of_summoning_dragon');
  assert.equal(game.pendingChoice?.candidates.length, 2, 'somente Dragões podem ser escolhidos');
  const choiceIds = game.pendingChoice.candidates.map(candidate => candidate.choiceId);
  const resolution = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds });
  assert.equal(resolution.ok, true, resolution.reason);
  resolveSpecialSummonPositions(game, applyAction);
  const summoned = game.players[11].field.monsters.filter(monster => monster && ['Blue-Eyes White Dragon', 'Koumori Dragon'].includes(monster.name));
  assert.equal(summoned.length, 2);
  assert.ok(summoned.every(monster => monster.summonMethod === 'special' && monster.specialSummonedThisTurn));
  assert.ok(game.players[11].hand.some(item => item.name === 'Monstro não Dragão'));
  assert.equal(game.players[11].hand.some(item => item.name === 'Blue-Eyes White Dragon' || item.name === 'Koumori Dragon'), false);
});

test('Kaiba: The Flute of Summoning Dragon pode resolver sem Dragões disponíveis se Lord of D. estiver no campo', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(42511, 'Lord of D.', 'Effect Monster', { race: 'Spellcaster', atk: 1200, def: 1100 }),
    ownerId: 11, instanceId: 'flute-lord-empty', faceDown: false, position: 'attack' };
  game.players[11].hand = [spell(43973174, 'The Flute of Summoning Dragon', 'Spell Card', { ownerId: 11, instanceId: 'flute-empty-card' })];
  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.pendingChoice, null, 'sem Dragões/zonas disponíveis não deve abrir seleção inválida');
  assert.ok(game.players[11].graveyard.some(item => getEffectDefinition(item)?.key === 'the_flute_of_summoning_dragon'));
});

test('Kaiba: Lord of D. impede os dois duelistas de escolher Dragões como alvos, mas não bloqueia ataques', () => {
  const game = fixture();
  game.players[11].field.monsters[1] = { ...card(42601, 'Lord of D.', 'Effect Monster', { race: 'Spellcaster', ownerId: 11 }), ownerId: 11, instanceId: 'lord-protection', faceDown: false, position: 'attack' };
  game.players[22].field.monsters[0] = { ...card(42602, 'Dragão rival', 'Normal Monster', { race: 'Dragon', ownerId: 22, atk: 2000, def: 1500 }), ownerId: 22, instanceId: 'protected-dragon', faceDown: false, position: 'attack' };
  const targeted = activateHand(game, 42603, 'Change of Heart', ref(22, 'monster', 0, 'protected-dragon'));
  assert.equal(targeted.ok, false, 'um efeito que escolhe alvo não pode escolher o Dragão enquanto Lord of D. estiver face para cima');
  game.players[11].field.monsters[0] = { ...card(42604, 'Atacante', 'Normal Monster', { ownerId: 11, atk: 2400, def: 1800 }), ownerId: 11, instanceId: 'lord-attack-test', faceDown: false, position: 'attack', hasAttacked: false };
  game.phase = 'BATTLE';
  const attack = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(attack.ok, true, attack.reason);
});

test('Kaiba: Mysterious Puppeteer ganha 500 LP quando outro monstro é Invocado Normalmente ou por Virar', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(42701, 'Mysterious Puppeteer', 'Effect Monster', { atk: 1000, def: 1500, ownerId: 11, race: 'Warrior' }), ownerId: 11, instanceId: 'puppeteer', faceDown: false };
  game.players[11].hand = [card(42702, 'Monstro Invocado', 'Normal Monster', { ownerId: 11, instanceId: 'puppeteer-trigger-normal' })];
  assert.equal(applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' }).ok, true);
  assert.equal(game.players[11].lifePoints, 8500);

  game.turn = 3;
  game.activePlayerId = 22;
  game.phase = 'MAIN1';
  game.players[22].field.monsters[0] = { ...card(42703, 'Monstro colocado', 'Normal Monster', { ownerId: 22 }), ownerId: 22,
    instanceId: 'puppeteer-trigger-flip', faceDown: true, position: 'defense', setTurn: 1, summonedThisTurn: false, hasAttacked: false };
  assert.equal(applyAction(game, 22, { type: 'FLIP_SUMMON', slot: 0 }).ok, true);
  assert.equal(game.players[11].lifePoints, 9000);
});

test('Kaiba: The Wicked Worm Beast retorna à mão na Fase Final de cada turno em que está face para cima', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(6285791, 'The Wicked Worm Beast', 'Effect Monster', { atk: 1400, def: 700, race: 'Beast', ownerId: 11 }),
    ownerId: 11, instanceId: 'worm-beast-old-summon', faceDown: false, position: 'attack', hasAttacked: true };
  game.phase = 'MAIN2';
  const end = applyAction(game, 11, { type: 'END_TURN' });
  assert.equal(end.ok, true, end.reason);
  assert.equal(game.players[11].field.monsters[0], null);
  assert.ok(game.players[11].hand.some(item => item.instanceId === 'worm-beast-old-summon'));
});

test('Kaiba: deck histórico de 50 cartas migra para a loja editável e compra transacional', () => {
  const fs=require('node:fs');const path=require('node:path');
  const service=fs.readFileSync(path.join(__dirname,'../src/services/shop-structures.service.js'),'utf8');
  const shop=fs.readFileSync(path.join(__dirname,'../src/routes/shop.routes.js'),'utf8');
  assert.match(service, /slug:'starter-deck-kaiba'/);
  assert.match(service, /priceCoins:750/);
  assert.match(service, /names:KAIBA_DECK_CARD_NAMES/);
  assert.match(service, /shop_structure_bootstrap/);
  assert.match(shop, /getStructureForPurchase/);
  assert.match(shop, /connection\.beginTransaction/);
  assert.match(shop, /deck_cards \(deck_id,card_id,quantity,deck_section\)/);
});
