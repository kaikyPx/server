'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { resolveSpecialSummonPositions } = require('./helpers/special-summon-position');
const { YUGI_DECK_CARD_NAMES, YUGI_CARD_RARITIES, normalizeYugiCardName } = require('../src/game/starter-deck-yugi');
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
  const a = Array.from({ length: 40 }, (_, i) => card(10000 + i, `Deck A ${i}`, 'Normal Monster', { atk: 1000, def: 1000, ownerId: 11 }));
  const b = Array.from({ length: 40 }, (_, i) => card(20000 + i, `Deck B ${i}`, 'Normal Monster', { atk: 1000, def: 1000, ownerId: 22 }));
  const game = createGame({ duelId: 2200, user1: { id: 11, username: 'Yugi' }, user2: { id: 22, username: 'Kaiba' }, deck1: a, deck2: b });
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
  game.players[playerId].field.spells[slot] = { ...spell(id, name, 'Trap Card', { ownerId: playerId, instanceId: `${playerId}-${name}`, faceDown: true, setTurn: 1 }), ownerId: playerId, instanceId: `${playerId}-${name}`, faceDown: true, setTurn: 1 };
}

test('Yugi: manifesto do Starter Deck tem 50 cartas únicas e as raridades históricas esperadas', () => {
  assert.equal(YUGI_DECK_CARD_NAMES.length, 50);
  assert.equal(new Set(YUGI_DECK_CARD_NAMES.map(normalizeYugiCardName)).size, 50);
  assert.equal(YUGI_CARD_RARITIES['dark magician'], 'ultra rare');
  assert.equal(YUGI_CARD_RARITIES['card destruction'], 'super rare');
  assert.equal(YUGI_CARD_RARITIES['soul exchange'], 'super rare');
});

test('Yugi: os quatro efeitos resolvem pelo passcode oficial e reconhecem nomes em português', () => {
  assert.equal(getEffectDefinition({ id: 72892473, name: 'Destruição de Cartas', type: 'Spell Card' })?.key, 'card_destruction');
  assert.equal(getEffectDefinition({ id: 68005187, name: 'Troca de Almas', type: 'Spell Card' })?.key, 'soul_exchange');
  assert.equal(getEffectDefinition({ id: 59197169, name: 'Yami', type: 'Spell Card' })?.key, 'yami');
  assert.equal(getEffectDefinition({ id: '059197169', name: 'Yami', type: 'Spell Card' })?.key, 'yami', 'o ID preenchido com zero inicial também deve ser normalizado');
  assert.equal(getEffectDefinition({ id: 37120512, name: 'Espada Sombria da Destruição', type: 'Spell Card' })?.key, 'sword_of_dark_destruction');
});

test('Yugi: Yami ajusta continuamente Demônio, Mago e Fada com raças localizadas', () => {
  const game = fixture();
  const player = game.players[11];
  const opponent = game.players[22];
  player.hand = [spell(59197169, 'Yami', 'Spell Card', { race: 'Campo', ownerId: 11, instanceId: 'yami-localized' })];
  player.field.monsters[0] = { ...card(32101, 'Demônio', 'Normal Monster', { atk: 1000, def: 800, race: 'Demônio' }), ownerId: 11, instanceId: 'yami-fiend', faceDown: false };
  player.field.monsters[1] = { ...card(32102, 'Mago', 'Normal Monster', { atk: 900, def: 1000, race: 'Mago' }), ownerId: 11, instanceId: 'yami-spellcaster', faceDown: false };
  opponent.field.monsters[0] = { ...card(32103, 'Fada', 'Normal Monster', { atk: 1400, def: 1300, race: 'Fada', ownerId: 22 }), ownerId: 22, instanceId: 'yami-fairy', faceDown: false };

  const placement = applyAction(game, 11, { type: 'SET', handIndex: 0 });
  assert.equal(placement.ok, true, placement.reason);
  assert.equal(player.field.fieldSpell?.instanceId, 'yami-localized');
  const ownView = viewFor(game, 11).players['11'].field.monsters;
  const rivalView = viewFor(game, 11).players['22'].field.monsters;
  assert.deepEqual([ownView[0].atk, ownView[0].def], [1200, 1000]);
  assert.deepEqual([ownView[1].atk, ownView[1].def], [1100, 1200]);
  assert.deepEqual([rivalView[0].atk, rivalView[0].def], [1200, 1100]);
});

test('Yugi: passcodes oficiais das cartas solicitadas são reconhecidos sem depender do nome inglês', () => {
  const cases = [
    [90928333, 'dark_factory_mass_production'], [79759861, 'tribute_to_the_doomed'], [85602018, 'last_will'],
    [37457534, 'castle_walls'], [82732705, 'skill_drain'], [98427577, 'reinforcements_trap'],
    [60082869, 'dust_tornado'], [42703248, 'giant_trunade'], [32344688, 'the_stern_mystic'],
    [83555666, 'ring_of_destruction'], [77622396, 'reverse_trap'], [4031928, 'change_of_heart'], [19159413, 'de_spell'], [84257639, 'dian_keto_cure_master'], [12607053, 'waboku'], [80604091, 'ultimate_offering']
  ];
  for (const [id, key] of cases) assert.equal(getEffectDefinition({ id, name: 'nome importado', type: 'Spell Card' })?.key, key, `ID ${id} deve resolver ${key}`);
  assert.equal(getEffectDefinition({ id: 85602018, name: 'Última Vontade', type: 'Spell Card' })?.key, 'last_will');
});

test('Yugi: Last Will também abre a escolha se um monstro foi enviado ao Cemitério antes de ativá-la no mesmo turno', () => {
  const game = fixture();
  const player = game.players[11];
  const opponent = game.players[22];
  player.field.monsters[0] = { ...card(31411, 'Força Exilada', 'Effect Monster', { ownerId: 11 }), ownerId: 11,
    instanceId: 'last-will-prior-monster', faceDown: false };
  opponent.field.monsters[0] = { ...card(31412, 'Alvo de Força Exilada', 'Normal Monster', { ownerId: 22 }), ownerId: 22,
    instanceId: 'last-will-prior-target', faceDown: false };
  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0,
    target: ref(22, 'monster', 0, 'last-will-prior-target') }).ok, true);
  assert.equal(player.lastMonsterSentToGraveyardTurn, game.turn);
  player.deck = [{ ...card(31413, 'Alvo Last Will anterior', 'Normal Monster', { atk: 1400, ownerId: 11 }), ownerId: 11, instanceId: 'last-will-prior-target-deck' }];
  player.hand = [spell(85602018, 'Last Will', 'Spell Card', { ownerId: 11, instanceId: 'last-will-after-send' })];
  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.pendingChoice?.type, 'deck_search', 'o efeito deve disparar pela condição já cumprida neste turno');
  assert.equal(game.pendingChoice?.filterKey, 'last_will');
  const choice = game.pendingChoice.candidates.find(candidate => candidate.card.instanceId === 'last-will-prior-target-deck');
  assert.ok(choice);
  assert.equal(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: choice.choiceId }).ok, true);
  resolveSpecialSummonPositions(game, applyAction);
  assert.ok(player.field.monsters.some(monster => monster?.instanceId === 'last-will-prior-target-deck'));
});

test('Yugi: Change of Heart toma o controle e o monstro retorna no fim do turno', () => {
  const game = fixture();
  game.players[22].field.monsters[1] = { ...card(31001, 'Monstro rival', 'Normal Monster', { ownerId: 22 }), ownerId: 22, instanceId: 'coh-target', position: 'attack' };
  const result = activateHand(game, 31002, 'Change of Heart', ref(22, 'monster', 1, 'coh-target'));
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].field.monsters[1], null);
  assert.equal(game.players[11].field.monsters[0].instanceId, 'coh-target');
  assert.equal(game.players[11].field.monsters[0].controlOriginalControllerId, 22);
  assert.equal(applyAction(game, 11, { type: 'SELECT_PHASE', phase: 'END' }).ok, true);
  assert.equal(game.activePlayerId, 22);
  assert.ok(game.players[22].field.monsters.some(monster => monster?.instanceId === 'coh-target'));
  assert.equal(game.players[11].field.monsters.some(monster => monster?.instanceId === 'coh-target'), false);
});

test('Yugi: Change of Heart limpa bloqueios herdados e permite atacar e mudar a posição do monstro controlado', () => {
  for (const actionType of ['attack', 'position']) {
    const game = fixture();
    game.players[22].field.monsters[1] = { ...card(31011, 'Monstro rival usado', 'Normal Monster', { ownerId: 22, atk: 1700 }),
      ownerId: 22, instanceId: `coh-action-${actionType}`, position: 'attack', faceDown: false,
      hasAttacked: true, positionChangedThisTurn: true, summonedThisTurn: true };
    const result = activateHand(game, 31012, 'Change of Heart', ref(22, 'monster', 1, `coh-action-${actionType}`));
    assert.equal(result.ok, true, result.reason);
    const zone = game.players[11].field.monsters.findIndex(monster => monster?.instanceId === `coh-action-${actionType}`);
    assert.ok(zone >= 0, 'a carta deve ficar sob controle do ativador');
    const controlled = game.players[11].field.monsters[zone];
    assert.equal(controlled.hasAttacked, false);
    assert.equal(controlled.positionChangedThisTurn, false);
    assert.equal(controlled.summonedThisTurn, false);
    if (actionType === 'attack') {
      game.phase = 'BATTLE';
      game.players[22].field.monsters[0] = null;
      const attack = applyAction(game, 11, { type: 'ATTACK', attackerSlot: zone, targetSlot: null });
      assert.equal(attack.ok, true, attack.reason);
      assert.equal(game.players[11].field.monsters[zone]?.hasAttacked, true);
    } else {
      const position = applyAction(game, 11, { type: 'SET_POSITION', slot: zone, position: 'defense' });
      assert.equal(position.ok, true, position.reason);
      assert.equal(game.players[11].field.monsters[zone]?.position, 'defense');
    }
  }
});

test('Yugi: Soul Exchange obriga usar o monstro rival escolhido como tributo e impede a Fase de Batalha', () => {
  const game = fixture();
  game.players[22].field.monsters[0] = { ...card(31101, 'Tributo rival', 'Normal Monster', { ownerId: 22 }), ownerId: 22, instanceId: 'soul-target', position: 'attack' };
  game.players[11].field.monsters[1] = { ...card(31104, 'Tributo próprio', 'Normal Monster'), ownerId: 11, instanceId: 'own-tribute' };
  assert.equal(activateHand(game, 68005187, 'Troca de Almas', ref(22, 'monster', 0, 'soul-target')).ok, true);
  game.players[11].hand = [{ ...card(31103, 'Summoned Skull', 'Normal Monster', { level: 6, atk: 2500 }), ownerId: 11, instanceId: 'summoned-skull' }];
  const illegalSubstitution = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack', tributeSlots: [1] });
  assert.equal(illegalSubstitution.ok, false, 'não pode substituir o alvo obrigatório por um tributo próprio');
  assert.ok(game.players[11].field.monsters[1]?.instanceId === 'own-tribute');
  const summon = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack', tributeSlots: [] });
  assert.equal(summon.ok, true, summon.reason);
  assert.ok(game.players[22].graveyard.some(monster => monster.instanceId === 'soul-target'));
  assert.ok(game.players[11].field.monsters.some(monster => monster?.name === 'Summoned Skull'));
  assert.equal(applyAction(game, 11, { type: 'SELECT_PHASE', phase: 'BATTLE' }).ok, false);
});

test('Yugi: Soul Exchange não vaza o nome do monstro rival escolhido quando ele está virado para baixo', () => {
  const game = fixture();
  game.players[22].field.monsters[0] = { ...card(31121, 'Monstro Secreto', 'Normal Monster', { ownerId: 22 }), ownerId: 22,
    instanceId: 'soul-hidden-target', faceDown: true, position: 'defense' };
  const result = activateHand(game, 68005187, 'Troca de Almas', ref(22, 'monster', 0, 'soul-hidden-target'));
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].soulExchangeTarget.instanceId, 'soul-hidden-target');
  assert.equal(viewFor(game, 11).players['11'].soulExchangeTargetName, null);
  assert.equal(viewFor(game, 22).players['11'].soulExchangeTargetName, null);
  assert.equal(viewFor(game, 11).players['22'].field.monsters[0].hidden, true);
  assert.ok(!viewFor(game, 11).log.some(entry => entry.message.includes('Monstro Secreto')));
  assert.ok(!viewFor(game, 22).log.some(entry => entry.message.includes('Monstro Secreto')));
});

test('Yugi: De-Spell destrói Magia colocada, mas apenas revela e recoloca Armadilha', () => {
  {
    const game = fixture();
    setTrap(game, 22, 0, 'Magia Colocada', 31201);
    game.players[22].field.spells[0].type = 'Spell Card';
    const result = activateHand(game, 31202, 'De-Spell', ref(22, 'spell', 0, '22-Magia Colocada'));
    assert.equal(result.ok, true, result.reason);
    assert.equal(game.players[22].field.spells[0], null);
  }
  {
    const game = fixture();
    setTrap(game, 22, 0, 'Armadilha Colocada', 31203);
    const result = activateHand(game, 31204, 'De-Spell', ref(22, 'spell', 0, '22-Armadilha Colocada'));
    assert.equal(result.ok, true, result.reason);
    assert.equal(game.players[22].field.spells[0].faceDown, true);
    assert.equal(game.players[22].graveyard.some(card => card.name === 'Armadilha Colocada'), false);
  }
});

test('Yugi: Dian Keto the Cure Master recupera exatamente 1000 LP', () => {
  const game = fixture();
  game.players[11].lifePoints = 5400;
  assert.equal(activateHand(game, 31301, 'Dian Keto the Cure Master').ok, true);
  assert.equal(game.players[11].lifePoints, 6400);
});

test('Yugi: Last Will abre escolha e Invoca do Deck um monstro com até 1500 ATK', () => {
  const game = fixture();
  game.players[11].deck = [{ ...card(31401, 'Alvo Last Will', 'Normal Monster', { atk: 1400, ownerId: 11 }), ownerId: 11, instanceId: 'last-will-target' }];
  game.players[11].field.monsters[0] = { ...card(31402, 'Monstro tributável', 'Normal Monster', { ownerId: 11 }), ownerId: 11, instanceId: 'last-will-cost', position: 'attack' };
  assert.equal(activateHand(game, 31403, 'Last Will').ok, true);
  game.players[11].hand = [spell(31404, 'Dark Hole', 'Spell Card', { ownerId: 11, instanceId: 'dark-hole-trigger' })];
  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }).ok, true);
  assert.equal(game.pendingChoice?.type, 'deck_search');
  assert.equal(game.pendingChoice.filterKey, 'last_will');
  const chosen = game.pendingChoice.candidates.find(candidate => candidate.card.name === 'Alvo Last Will');
  assert.ok(chosen);
  const summon = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: chosen.choiceId });
  assert.equal(summon.ok, true, summon.reason);
  resolveSpecialSummonPositions(game, applyAction);
  assert.ok(game.players[11].field.monsters.some(monster => monster?.instanceId === 'last-will-target'));
  assert.equal(game.players[11].deck.some(monster => monster.instanceId === 'last-will-target'), false);
});

test('Yugi: Sword of Dark Destruction modifica ATK e DEF somente de monstro DARK', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(31501, 'Monstro DARK', 'Normal Monster', { atk: 1600, def: 1200, attribute: 'TREVAS' }), ownerId: 11, instanceId: 'dark-equip-target', position: 'attack', faceDown: false };
  const result = activateHand(game, 37120512, 'Espada Sombria da Destruição', ref(11, 'monster', 0, 'dark-equip-target'));
  assert.equal(result.ok, true, result.reason);
  const visible = viewFor(game, 11).players['11'].field.monsters[0];
  assert.equal(visible.atk, 2000);
  assert.equal(visible.def, 1000);
  const wrong = fixture();
  wrong.players[11].field.monsters[0] = { ...card(31503, 'Monstro LIGHT', 'Normal Monster', { attribute: 'LIGHT' }), ownerId: 11, instanceId: 'light-equip-target', faceDown: false };
  const invalid = activateHand(wrong, 31504, 'Sword of Dark Destruction', ref(11, 'monster', 0, 'light-equip-target'));
  assert.equal(invalid.ok, false);
});

test('Yugi: Castle Walls aumenta DEF em 500 até o fim do turno', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(31601, 'Defensor', 'Normal Monster', { atk: 1000, def: 1400 }), ownerId: 11, instanceId: 'castle-target', faceDown: false };
  setTrap(game, 11, 0, 'Castle Walls', 31602);
  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0, target: ref(11, 'monster', 0, 'castle-target') });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].def, 1900);
});

test('Yugi: Reinforcements aumenta ATK em 500 até o fim do turno', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(31701, 'Atacante', 'Normal Monster', { atk: 1100, def: 900 }), ownerId: 11, instanceId: 'reinforcement-target', faceDown: false };
  setTrap(game, 11, 0, 'Reinforcements', 31702);
  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0, target: ref(11, 'monster', 0, 'reinforcement-target') });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].atk, 1600);
});

test('Yugi: Reverse Trap inverte os modificadores de ATK/DEF durante o turno', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(31801, 'Guerreiro', 'Normal Monster', { atk: 1000, def: 1200 }), ownerId: 11, instanceId: 'reverse-target', faceDown: false };
  game.players[11].field.fieldSpell = { ...spell(31802, 'Sogen', 'Field Spell', { race: 'Field', ownerId: 11 }), ownerId: 11, instanceId: 'sogen-active', faceDown: false, activated: true, isFieldSpell: true };
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].atk, 1200);
  setTrap(game, 11, 0, 'Reverse Trap', 31803);
  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0 }).ok, true);
  const reversed = viewFor(game, 11).players['11'].field.monsters[0];
  assert.equal(reversed.atk, 800);
  assert.equal(reversed.def, 1000);
});

test('Yugi: Waboku impede dano de batalha e destruição dos monstros do controlador', () => {
  const game = fixture();
  game.phase = 'BATTLE';
  game.players[11].field.monsters[0] = { ...card(31901, 'Atacante forte', 'Normal Monster', { atk: 1800, def: 1000 }), ownerId: 11, instanceId: 'waboku-attacker', faceDown: false, position: 'attack', hasAttacked: false };
  game.players[22].field.monsters[0] = { ...card(31902, 'Defensor fraco', 'Normal Monster', { atk: 1000, def: 800, ownerId: 22 }), ownerId: 22, instanceId: 'waboku-defender', faceDown: false, position: 'attack' };
  setTrap(game, 22, 0, 'Waboku', 31903);
  const attack = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(attack.ok, true, attack.reason);
  assert.ok(game.chain);
  const activation = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.players[22].lifePoints, 8000);
  assert.ok(game.players[22].field.monsters[0], 'Waboku protege o monstro de ser destruído por batalha');
});

test('Yugi: Ultimate Offering cobra 500 LP por cada Invocação/Colocação que concede', () => {
  const game = fixture();
  setTrap(game, 11, 0, 'Ultimate Offering', 32001);
  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0 });
  assert.equal(activated.ok, true, activated.reason);
  assert.ok(game.players[11].field.spells[0]?.activated);
  game.players[11].hand = [
    { ...card(32002, 'Monstro inicial', 'Normal Monster', { atk: 1000, def: 1000 }), ownerId: 11, instanceId: 'offering-first' },
    { ...card(32003, 'Monstro adicional', 'Normal Monster', { atk: 1200, def: 1200 }), ownerId: 11, instanceId: 'offering-second' }
  ];
  assert.equal(applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack', tributeSlots: [] }).ok, true);
  const illegalFreeSummon = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack', tributeSlots: [] });
  assert.equal(illegalFreeSummon.ok, false, 'não concede Invocação adicional gratuita');
  const second = applyAction(game, 11, { type: 'ULTIMATE_OFFERING_SUMMON', handIndex: 0, position: 'attack', tributeSlots: [] });
  assert.equal(second.ok, true, second.reason);
  assert.equal(game.players[11].lifePoints, 7500);
  assert.ok(game.players[11].field.monsters.some(monster => monster?.name === 'Monstro adicional'));
});

test('Yugi: Ultimate Offering abre a janela padrão após ação do oponente e suspende o ataque até a escolha', () => {
  const game = fixture();
  game.phase = 'BATTLE';
  game.activePlayerId = 22;
  game.players[22].field.monsters[0] = { ...card(32010, 'Atacante de Kaiba', 'Normal Monster', { ownerId: 22, atk: 1800 }),
    ownerId: 22, instanceId: 'offering-attacker', position: 'attack', faceDown: false, hasAttacked: false };
  setTrap(game, 11, 0, 'Ultimate Offering', 80604091);
  game.players[11].hand = [{ ...card(32012, 'Monstro na resposta', 'Normal Monster'), ownerId: 11, instanceId: 'offering-response' }];

  const attack = applyAction(game, 22, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(attack.ok, true, attack.reason);
  assert.equal(attack.chainOpened, true, 'o atacante deve aguardar uma resposta legal');
  assert.equal(game.chain?.priorityPlayerId, 11, 'a prioridade passa ao controlador de Oferta Suprema');
  assert.equal(game.players[11].lifePoints, 8000, 'o custo não é cobrado antes de escolher ativar');

  const activation = applyAction(game, 11, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.pendingOfferingSummon?.playerId, 11, 'a resolução deve aguardar a escolha do monstro');
  assert.equal(game.players[11].lifePoints, 7500, 'os 500 LP são pagos na ativação');
  assert.equal(game.players[11].field.spells[0].faceDown, false);
  assert.equal(applyAction(game, 22, { type: 'CHAIN_PASS' }).ok, false, 'o oponente não pode continuar durante a escolha pendente');

  const summon = applyAction(game, 11, { type: 'ULTIMATE_OFFERING_SUMMON', handIndex: 0, position: 'defense', tributeSlots: [] });
  assert.equal(summon.ok, true, summon.reason);
  assert.equal(game.players[11].lifePoints, 7500, 'não cobra novamente ao concluir a seleção');
  assert.equal(game.players[11].field.monsters.find(monster => monster?.instanceId === 'offering-response')?.faceDown, true);
  assert.equal(game.pendingOfferingSummon, null);
});

test('Yugi: Wall of Illusion devolve para a mão o atacante que permanece no campo', () => {
  const game = fixture();
  game.phase = 'BATTLE';
  game.players[11].field.monsters[0] = { ...card(32101, 'Atacante', 'Normal Monster', { atk: 2000, def: 1000 }), ownerId: 11, instanceId: 'wall-attacker', position: 'attack', faceDown: false, hasAttacked: false };
  game.players[22].field.monsters[0] = { ...card(32102, 'Wall of Illusion', 'Effect Monster', { atk: 1000, def: 1850, ownerId: 22 }), ownerId: 22, instanceId: 'wall-defender', position: 'defense', faceDown: false };
  assert.equal(applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 }).ok, true);
  assert.equal(game.players[11].field.monsters[0], null);
  assert.ok(game.players[11].hand.some(monster => monster.instanceId === 'wall-attacker'));
});

test('Yugi: Wall of Illusion também devolve o atacante quando está em posição de Ataque', () => {
  const game = fixture();
  game.phase = 'BATTLE';
  game.players[11].field.monsters[0] = { ...card(32111, 'Atacante forte', 'Normal Monster', { atk: 1800, def: 1000 }), ownerId: 11, instanceId: 'wall-attack-position-attacker', position: 'attack', faceDown: false, hasAttacked: false };
  game.players[22].field.monsters[0] = { ...card(32112, 'Wall of Illusion', 'Effect Monster', { atk: 1000, def: 1850 }), ownerId: 22, instanceId: 'wall-attack-position', position: 'attack', faceDown: false };
  const attack = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(attack.ok, true, attack.reason);
  assert.equal(game.players[22].field.monsters[0], null, 'Wall é destruída pelo atacante mais forte');
  assert.ok(game.players[11].hand.some(monster => monster.instanceId === 'wall-attack-position-attacker'), 'atacante retorna à mão depois da etapa de dano');
});

test('Yugi: The Stern Mystic mostra uma janela privada de 2 segundos com todas as cartas colocadas', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(32201, 'The Stern Mystic', 'Flip Effect Monster', { atk: 1500, def: 1200 }), ownerId: 11, instanceId: 'stern-mystic', faceDown: true, position: 'defense', summonedThisTurn: false, setTurn: 1 };
  game.players[22].field.monsters[1] = { ...card(32203, 'Monstro secreto', 'Flip Effect Monster', { imageUrl: 'https://cards.example/secret-monster.jpg' }), ownerId: 22, instanceId: 'stern-secret-monster', faceDown: true, position: 'defense', summonedThisTurn: false, setTurn: 1 };
  setTrap(game, 22, 0, 'Armadilha secreta', 32202);
  const flip = applyAction(game, 11, { type: 'SET_POSITION', slot: 0, position: 'attack' });
  assert.equal(flip.ok, true, flip.reason);
  const ownerView = viewFor(game, 11);
  const opponentView = viewFor(game, 22);
  assert.equal(ownerView.pendingSternMysticReveal.durationMs, 2000, 'a janela deve durar dois segundos');
  assert.deepEqual(ownerView.pendingSternMysticReveal.cards.map(item => item.name).sort(), ['Armadilha secreta', 'Monstro secreto']);
  assert.equal(ownerView.pendingSternMysticReveal.cards.find(item => item.name === 'Monstro secreto').imageUrl, 'https://cards.example/secret-monster.jpg');
  assert.equal(opponentView.pendingSternMysticReveal, null, 'o oponente não recebe os nomes/cartas da janela privada');
  assert.ok(!opponentView.log.some(entry => /Armadilha secreta|Monstro secreto/.test(entry.message)), 'a identidade revelada não vaza pelo log público');
  assert.equal(game.players[22].field.spells[0].faceDown, true, 'a armadilha permanece fisicamente colocada');
  assert.equal(game.players[22].field.monsters[1].faceDown, true, 'o monstro permanece fisicamente colocado');
  assert.equal(game.pendingTriggers.some(trigger => trigger.card?.instanceId === 'stern-secret-monster'), false, 'revelar não ativa outros Efeitos de Virar');
});

test('Yugi: as 50 cartas da lista original podem entrar no catálogo com o tipo correto', () => {
  const effectCards = new Map([
    ['Card Destruction', 'Spell Card'], ['Soul Exchange', 'Spell Card'], ['Dragon Capture Jar', 'Trap Card'],
    ['Ultimate Offering', 'Trap Card'], ['Wall of Illusion', 'Effect Monster'], ['Book of Secret Arts', 'Spell Card'],
    ['Sword of Dark Destruction', 'Spell Card'], ['Yami', 'Spell Card'], ['Man-Eater Bug', 'Flip Effect Monster'],
    ['The Stern Mystic', 'Flip Effect Monster'], ['Trap Master', 'Flip Effect Monster'], ['Change of Heart', 'Spell Card'],
    ['Dark Hole', 'Spell Card'], ['De-Spell', 'Spell Card'], ['Dian Keto the Cure Master', 'Spell Card'],
    ['Fissure', 'Spell Card'], ['Last Will', 'Spell Card'], ['Monster Reborn', 'Spell Card'], ['Remove Trap', 'Spell Card'],
    ['Castle Walls', 'Trap Card'], ['Reinforcements', 'Trap Card'], ['Reverse Trap', 'Trap Card'], ['Trap Hole', 'Trap Card'],
    ['Two-Pronged Attack', 'Trap Card'], ['Waboku', 'Trap Card']
  ]);
  assert.equal(effectCards.size, 25);
  for (const [index, name] of YUGI_DECK_CARD_NAMES.entries()) {
    const type = effectCards.get(name) || 'Normal Monster';
    const candidate = { id: 980000 + index, name, card_type: type, first_tcg_date: '2002-03-29' };
    assert.equal(isApprovedGameCard(candidate), true, `${name} deve estar liberada na lista inicial`);
    if (effectCards.has(name)) assert.equal(hasValidatedEffect(candidate), true, `${name} precisa de efeito testado`);
  }
});

test('Yugi: deck histórico de 50 cartas migra para a loja editável e compra transacional', () => {
  const fs=require('node:fs');const path=require('node:path');
  const service=fs.readFileSync(path.join(__dirname,'../src/services/shop-structures.service.js'),'utf8');
  const shop=fs.readFileSync(path.join(__dirname,'../src/routes/shop.routes.js'),'utf8');
  assert.match(service, /slug:'starter-deck-yugi'/);
  assert.match(service, /priceCoins:750/);
  assert.match(service, /names:YUGI_DECK_CARD_NAMES/);
  assert.match(service, /shop_structure_bootstrap/);
  assert.match(shop, /getStructureForPurchase/);
  assert.match(shop, /connection\.beginTransaction/);
  assert.match(shop, /deck_cards \(deck_id,card_id,quantity,deck_section\)/);
});

test('Yugi: todos os efeitos jogáveis da lista são registrados e aprovados pela whitelist', () => {
  const effectCards = [
    ['Card Destruction', 'Spell Card'], ['Soul Exchange', 'Spell Card'], ['Dragon Capture Jar', 'Trap Card'],
    ['Ultimate Offering', 'Trap Card'], ['Wall of Illusion', 'Effect Monster'], ['Book of Secret Arts', 'Spell Card'],
    ['Sword of Dark Destruction', 'Spell Card'], ['Yami', 'Spell Card'], ['Man-Eater Bug', 'Flip Effect Monster'],
    ['The Stern Mystic', 'Flip Effect Monster'], ['Trap Master', 'Flip Effect Monster'], ['Change of Heart', 'Spell Card'],
    ['Dark Hole', 'Spell Card'], ['De-Spell', 'Spell Card'], ['Dian Keto the Cure Master', 'Spell Card'],
    ['Fissure', 'Spell Card'], ['Last Will', 'Spell Card'], ['Monster Reborn', 'Spell Card'], ['Remove Trap', 'Spell Card'],
    ['Castle Walls', 'Trap Card'], ['Reinforcements', 'Trap Card'], ['Reverse Trap', 'Trap Card'], ['Trap Hole', 'Trap Card'],
    ['Two-Pronged Attack', 'Trap Card'], ['Waboku', 'Trap Card']
  ];
  for (const [name, card_type] of effectCards) {
    const definition = getEffectDefinition({ name });
    assert.ok(definition, `${name} tem uma definição de efeito`);
    assert.equal(hasValidatedEffect({ id: 990000 + name.length, name, card_type, first_tcg_date: '2002-03-29' }), true, `${name} passa pela whitelist do motor`);
    assert.equal(isApprovedGameCard({ id: 990000 + name.length, name, card_type, first_tcg_date: '2002-03-29' }), true, `${name} entra no catálogo aprovado`);
  }
});
