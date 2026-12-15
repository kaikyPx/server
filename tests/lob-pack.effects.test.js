'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { PACK_CARD_NAMES, FIELD_SPELL_EFFECTS, EQUIP_SPELL_EFFECTS } = require('../src/game/legend-blue-eyes-pack');
const { isApprovedGameCard, hasValidatedEffect, hasValidatedSummonMechanic } = require('../src/game/card-eligibility');

function card(id, name, type = 'Effect Monster', opts = {}) {
  return { id, name, type, atk: opts.atk ?? 1200, def: opts.def ?? 900, level: opts.level ?? 4,
    race: opts.race ?? 'Warrior', description: '', imageUrl: null, ...opts };
}
function spell(id, name, type = 'Spell Card', opts = {}) {
  return card(id, name, type, { atk: 0, def: 0, level: 0, race: /field spell/i.test(type) ? 'Field' : '', ...opts });
}
function fixture() {
  const a = Array.from({ length: 40 }, (_, i) => card(1000 + i, `Deck A ${i}`));
  const b = Array.from({ length: 40 }, (_, i) => card(2000 + i, `Deck B ${i}`));
  const game = createGame({ duelId: 1200, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: a, deck2: b });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  game.players[11].normalSummoned = false;
  game.players[22].normalSummoned = false;
  return game;
}
function targeted(ownerId, zone, slot, instanceId) {
  return { ownerId, zone, slot, ...(instanceId ? { instanceId } : {}) };
}
function activateHand(game, id, name, target = null, type = 'Spell Card', opts = {}) {
  const p = game.players[11];
  p.hand = [spell(id, name, type, { ...opts, ownerId: 11, instanceId: `hand-${id}-${name}` })];
  return applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0, ...(target ? { target } : {}) });
}

 test('LOB: o manifesto contém 126 nomes únicos e seus efeitos/mechanics estão aprovados', () => {
  assert.equal(PACK_CARD_NAMES.length, 126);
  assert.equal(new Set(PACK_CARD_NAMES).size, 126);
  for (const [name, type] of [
    ['Final Flame', 'Spell Card'], ['Forest', 'Spell Card'], ['Beast Fangs', 'Spell Card'],
    ['Man-Eater Bug', 'Effect Monster'], ['Armed Ninja', 'Flip Effect Monster'],
    ['Exodia the Forbidden One', 'Effect Monster']
  ]) {
    const candidate = { id: 900000 + name.length, name, card_type: type };
    assert.equal(isApprovedGameCard(candidate), true, `${name} precisa estar liberada pelo catálogo/testes`);
    if (type.includes('Spell')) assert.equal(hasValidatedEffect(candidate), true, `${name} deve ter efeito aprovado`);
  }
  assert.equal(hasValidatedSummonMechanic({ id: 900100, name: 'Charubin the Fire Knight', card_type: 'Fusion Monster' }), true);
});

test('LOB: efeitos de dano direto aplicam os valores corretos', () => {
  for (const [id, name, damage] of [[900011, 'Final Flame', 600], [900012, 'Hinotama', 500], [900013, 'Sparks', 200]]) {
    const game = fixture();
    const result = activateHand(game, id, name);
    assert.equal(result.ok, true, result.reason);
    assert.equal(game.players[22].lifePoints, 8000 - damage, `${name} deve causar ${damage} de dano`);
    assert.ok(game.players[11].graveyard.some(item => item.name === name), `${name} vai ao Cemitério após resolver`);
  }
});

test('LOB: cartas de recuperação restauram os LP corretos', () => {
  for (const [id, name, amount] of [[900021, "Goblin's Secret Remedy", 1000], [900022, 'Red Medicine', 500]]) {
    const game = fixture();
    const result = activateHand(game, id, name);
    assert.equal(result.ok, true, result.reason);
    assert.equal(game.players[11].lifePoints, 8000 + amount, `${name} deve recuperar ${amount} LP`);
  }
});

test('LOB: Gravedigger Ghoul abre a seleção e bane até dois monstros escolhidos do Cemitério rival', () => {
  const game = fixture();
  game.players[22].graveyard = [
    { ...card(91001, 'Monstro 1'), ownerId: 22, instanceId: 'grave-1' },
    { ...card(91002, 'Magia'), type: 'Spell Card', ownerId: 22, instanceId: 'grave-spell' },
    { ...card(91003, 'Monstro 2'), ownerId: 22, instanceId: 'grave-2' }
  ];
  const result = activateHand(game, 900031, 'Gravedigger Ghoul');
  assert.equal(result.ok, true, result.reason);
  const choice = viewFor(game, 11).pendingChoice;
  assert.equal(choice.type, 'effect_multi_choice');
  const ids = ['Monstro 1', 'Monstro 2'].map(name => choice.candidates.find(item => item.card.name === name).choiceId);
  assert.equal(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: ids }).ok, true);
  assert.deepEqual(game.players[22].graveyard.map(item => item.name), ['Magia']);
  assert.equal(game.players[22].banished.filter(item => item.type.includes('Monster')).length, 2);
});

test('LOB: Stop Defense vira para cima o monstro rival em Defesa', () => {
  const game = fixture();
  game.players[22].field.monsters[0] = { ...card(92001, 'Defensor oculto', 'Normal Monster', { atk: 1000, def: 1500 }), ownerId: 22, instanceId: 'defender', position: 'defense', faceDown: true };
  const result = activateHand(game, 900041, 'Stop Defense', targeted(22, 'monster', 0, 'defender'));
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].field.monsters[0].position, 'attack');
  assert.equal(game.players[22].field.monsters[0].faceDown, false);
});

test('LOB: Two-Pronged Attack destrói exatamente dois monstros próprios e um rival selecionados', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(93001, 'Meu monstro A'), ownerId: 11, instanceId: 'own-monster-a' };
  game.players[11].field.monsters[2] = { ...card(93003, 'Meu monstro B'), ownerId: 11, instanceId: 'own-monster-b' };
  game.players[11].field.monsters[4] = { ...card(93004, 'Meu monstro preservado'), ownerId: 11, instanceId: 'own-monster-keep' };
  game.players[22].field.monsters[1] = { ...card(93002, 'Monstro rival'), ownerId: 22, instanceId: 'rival-monster' };
  game.players[11].field.spells[0] = { ...spell(900051, 'Two-Pronged Attack', 'Trap Card'), ownerId: 11, instanceId: 'two-pronged', faceDown: true, setTurn: 1 };
  const targets = { targets: [
    targeted(11, 'monster', 0, 'own-monster-a'),
    targeted(11, 'monster', 2, 'own-monster-b'),
    targeted(22, 'monster', 1, 'rival-monster')
  ] };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0, target: targets });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].field.monsters[0], null);
  assert.equal(game.players[11].field.monsters[2], null);
  assert.equal(game.players[22].field.monsters[1], null);
  assert.equal(game.players[11].field.monsters[4].name, 'Meu monstro preservado');
  assert.equal(game.players[11].graveyard.filter(item => ['Meu monstro A', 'Meu monstro B'].includes(item.name)).length, 2);
  assert.ok(game.players[22].graveyard.some(item => item.name === 'Monstro rival'));
  assert.ok(game.players[11].graveyard.some(item => item.name === 'Two-Pronged Attack'));
});

test('LOB: Two-Pronged Attack recusa alvos repetidos ou proporção de lados inválida', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(93011, 'Meu monstro A'), ownerId: 11, instanceId: 'own-a' };
  game.players[11].field.monsters[2] = { ...card(93012, 'Meu monstro B'), ownerId: 11, instanceId: 'own-b' };
  game.players[22].field.monsters[0] = { ...card(93013, 'Monstro rival A'), ownerId: 22, instanceId: 'rival-a' };
  game.players[22].field.monsters[1] = { ...card(93014, 'Monstro rival B'), ownerId: 22, instanceId: 'rival-b' };
  game.players[11].field.spells[0] = { ...spell(900052, 'Two-Pronged Attack', 'Trap Card'), ownerId: 11, instanceId: 'two-pronged-invalid', faceDown: true, setTurn: 1 };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0, target: { targets: [
    targeted(11, 'monster', 0, 'own-a'), targeted(11, 'monster', 0, 'own-a'), targeted(22, 'monster', 0, 'rival-a')
  ] } });
  assert.equal(result.ok, false);
  assert.match(result.reason, /três monstros diferentes/i);
  assert.equal(game.players[11].field.spells[0].faceDown, true, 'ativação inválida não revela nem consome a Armadilha');
});

test('LOB: Swords of Revealing Light revela monstros e bloqueia ataques', () => {
  const game = fixture();
  game.players[22].field.monsters[0] = { ...card(94001, 'Monstro virado'), ownerId: 22, instanceId: 'face-down-foe', position: 'defense', faceDown: true };
  const result = activateHand(game, 72302403, 'Swords of Revealing Light');
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].field.monsters[0].faceDown, false);
  const swords = game.players[11].field.spells.find(item => item?.name === 'Swords of Revealing Light');
  assert.ok(swords, 'Espadas deve permanecer na Zona de Magias/Armadilhas');
  assert.equal(swords.swordsTurnsRemaining, 3, 'contador começa em três turnos do oponente');
  assert.equal(viewFor(game, 11).players[11].field.spells.find(item => item?.name === 'Swords of Revealing Light').swordsTurnsRemaining, 3,
    'contador fica visível no estado público do campo');
  game.activePlayerId = 22;
  game.phase = 'BATTLE';
  game.players[22].field.monsters[0].position = 'attack';
  game.players[22].field.monsters[0].hasAttacked = false;
  const attack = applyAction(game, 22, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(attack.ok, false);
  assert.match(attack.reason, /Espadas da Luz Reveladora/);
});

test('LOB: Dragon Capture Jar fixa Dragões em Defesa', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(95001, 'Dragão teste', 'Normal Monster', { race: 'Dragon' }), ownerId: 11, instanceId: 'dragon-lock', position: 'attack', faceDown: false, summonedThisTurn: false };
  game.players[22].field.monsters[0] = { ...card(95002, 'Dragão secreto', 'Normal Monster', { race: 'Dragon' }), ownerId: 22, instanceId: 'dragon-hidden', position: 'defense', faceDown: true, summonedThisTurn: false };
  game.players[11].field.spells[0] = { ...spell(900061, 'Dragon Capture Jar', 'Trap Card'), ownerId: 11, instanceId: 'dragon-jar', faceDown: true, setTurn: 1 };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].field.monsters[0].position, 'defense');
  assert.equal(game.players[22].field.monsters[0].faceDown, true, 'Dragões colocados não são revelados pelo efeito');
  game.players[11].field.monsters[0].positionChangedThisTurn = false;
  const change = applyAction(game, 11, { type: 'SET_POSITION', slot: 0, position: 'attack' });
  assert.equal(change.ok, false);
  assert.match(change.reason, /Dragon Capture Jar/);
});

test('LOB: Magias de Campo aplicam o bônus correto por Raça', () => {
  const samples = [
    ['forest', 'Forest', 'Beast'], ['mountain', 'Mountain', 'Dragon'], ['sogen', 'Sogen', 'Warrior'],
    ['umi', 'Umi', 'Aqua'], ['wasteland', 'Wasteland', 'Dinosaur'], ['yami', 'Yami', 'Fiend']
  ];
  for (const [key, name, race] of samples) {
    assert.ok(FIELD_SPELL_EFFECTS[key]);
    const game = fixture();
    game.players[11].field.monsters[0] = { ...card(96001, `${race} alvo`, 'Normal Monster', { atk: 1200, def: 900, race }), ownerId: 11, instanceId: `field-${key}` };
    const result = activateHand(game, 901000 + key.length, name);
    assert.equal(result.ok, true, `${name}: ${result.reason}`);
    const shown = viewFor(game, 11).players['11'].field.monsters[0];
    assert.equal(shown.atk, 1400, `${name} deve adicionar 200 ATK a ${race}`);
    assert.equal(shown.def, 1100, `${name} deve adicionar 200 DEF a ${race}`);
  }
  const yami = fixture();
  yami.players[11].field.monsters[0] = { ...card(96009, 'Fada alvo', 'Normal Monster', { atk: 1200, def: 900, race: 'Fairy' }), ownerId: 11, instanceId: 'yami-fairy' };
  const result = activateHand(yami, 901009, 'Yami');
  assert.equal(result.ok, true, result.reason);
  const fairy = viewFor(yami, 11).players['11'].field.monsters[0];
  assert.equal(fairy.atk, 1000, 'Yami reduz 200 ATK de monstros Fada');
  assert.equal(fairy.def, 700, 'Yami reduz 200 DEF de monstros Fada');
});

test('LOB: Equipamentos dão bônus apenas à Raça correta', () => {
  const samples = [
    ['beast_fangs', 'Beast Fangs', 'Beast'], ['book_of_secret_arts', 'Book of Secret Arts', 'Spellcaster'],
    ['dark_energy', 'Dark Energy', 'Fiend'], ['dragon_treasure', 'Dragon Treasure', 'Dragon'],
    ['electro_whip', 'Electro-Whip', 'Thunder'], ['follow_wind', 'Follow Wind', 'Winged Beast'],
    ['laser_cannon_armor', 'Laser Cannon Armor', 'Insect'], ['legendary_sword', 'Legendary Sword', 'Warrior'],
    ['machine_conversion_factory', 'Machine Conversion Factory', 'Machine'], ['mystical_moon', 'Mystical Moon', 'Beast-Warrior'],
    ['power_of_kaishin', 'Power of Kaishin', 'Aqua'], ['raise_body_heat', 'Raise Body Heat', 'Dinosaur'],
    ['silver_bow_and_arrow', 'Silver Bow and Arrow', 'Fairy'], ['vile_germs', 'Vile Germs', 'Plant'], ['violet_crystal', 'Violet Crystal', 'Zombie']
  ];
  for (const [key, name, race] of samples) {
    assert.ok(EQUIP_SPELL_EFFECTS[key]);
    const game = fixture();
    game.players[11].field.monsters[0] = { ...card(97001, `${race} alvo`, 'Effect Monster', { atk: 1200, def: 900, race }), ownerId: 11, instanceId: `equip-${key}` };
    const target = targeted(11, 'monster', 0, `equip-${key}`);
    const result = activateHand(game, 902000 + key.length, name, target);
    assert.equal(result.ok, true, `${name}: ${result.reason}`);
    const shown = viewFor(game, 11).players['11'].field.monsters[0];
    assert.equal(shown.atk, 1500, `${name} deve dar +300 ATK a ${race}`);
    assert.equal(shown.def, 1200, `${name} deve dar +300 DEF a ${race}`);
    assert.ok(game.players[11].field.spells.some(item => item?.equippedToInstanceId === `equip-${key}`), `${name} fica vinculada ao monstro`);
  }
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(97002, 'Mago incompatível', 'Effect Monster', { race: 'Spellcaster' }), ownerId: 11, instanceId: 'wrong-race' };
  const invalid = activateHand(game, 902099, 'Beast Fangs', targeted(11, 'monster', 0, 'wrong-race'));
  assert.equal(invalid.ok, false);
  assert.equal(game.players[11].hand[0].name, 'Beast Fangs', 'a carta não é consumida quando o alvo é incompatível');
});

test('LOB: Remove Trap destrói apenas uma Armadilha virada para cima', () => {
  const game = fixture();
  game.players[22].field.spells[0] = { ...spell(900071, 'Armadilha aberta', 'Trap Card'), ownerId: 22, instanceId: 'face-up-trap', faceDown: false, activated: true };
  const result = activateHand(game, 900072, 'Remove Trap', targeted(22, 'spell', 0, 'face-up-trap'));
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].field.spells[0], null);
  assert.ok(game.players[22].graveyard.some(item => item.instanceId === 'face-up-trap'));
});

test('LOB: efeitos de Virar resolvem pelos eventos corretos', () => {
  {
    const game = fixture();
    game.players[11].field.monsters[0] = { ...card(54652250, 'Man-Eater Bug', 'Flip Effect Monster', { atk: 450, def: 600 }), ownerId: 11, instanceId: 'bug', faceDown: true, position: 'defense' };
    game.players[22].field.monsters[0] = { ...card(98001, 'Alvo do inseto'), ownerId: 22, instanceId: 'bug-target', position: 'attack' };
    assert.equal(applyAction(game, 11, { type: 'SET_POSITION', slot: 0, position: 'attack' }).ok, true);
    assert.equal(game.pendingChoice?.type, 'flip_target');
    const target = game.pendingChoice.candidates.find(candidate => candidate.card.instanceId === 'bug-target');
    assert.ok(target, 'o alvo do inseto deve ser apresentado para escolha');
    assert.equal(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: target.choiceId }).ok, true);
    assert.equal(game.players[22].field.monsters[0], null, 'Man-Eater Bug destrói o monstro selecionado');
  }
  {
    const game = fixture();
    game.players[11].field.monsters[0] = { ...card(98002, 'Hane-Hane', 'Flip Effect Monster', { atk: 450, def: 500 }), ownerId: 11, instanceId: 'hane', faceDown: true, position: 'defense' };
    game.players[22].field.monsters[0] = { ...card(98003, 'Monstro que volta'), ownerId: 22, instanceId: 'bounce-target', position: 'attack' };
    assert.equal(applyAction(game, 11, { type: 'SET_POSITION', slot: 0, position: 'attack' }).ok, true);
    assert.equal(game.pendingChoice?.type, 'flip_target');
    const target = game.pendingChoice.candidates.find(candidate => candidate.card.instanceId === 'bounce-target');
    assert.ok(target);
    assert.equal(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: target.choiceId }).ok, true);
    assert.equal(game.players[22].field.monsters[0], null);
    assert.ok(game.players[22].hand.some(item => item.instanceId === 'bounce-target'));
  }
  {
    const game = fixture();
    game.players[11].field.monsters[0] = { ...card(98002, 'Hane-Hane', 'Flip Effect Monster', { atk: 450, def: 500 }), ownerId: 11, instanceId: 'hane-extra-target', faceDown: true, position: 'defense' };
    const fusion = { ...card(98008, 'Fusão devolvida', 'Fusion Monster', { atk: 2500, def: 2000 }), ownerId: 22, instanceId: 'fusion-bounce-target', position: 'attack', summonMethod: 'fusion', properlySummoned: true };
    game.players[22].field.monsters[0] = fusion;
    game.players[22].extraDeck = [];
    assert.equal(applyAction(game, 11, { type: 'SET_POSITION', slot: 0, position: 'attack' }).ok, true);
    assert.equal(game.pendingChoice?.type, 'flip_target');
    const target = game.pendingChoice.candidates.find(candidate => candidate.card.instanceId === 'fusion-bounce-target');
    assert.ok(target);
    assert.equal(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: target.choiceId }).ok, true);
    assert.equal(game.players[22].field.monsters[0], null);
    assert.equal(game.players[22].hand.some(item => item.instanceId === 'fusion-bounce-target'), false, 'monstro de Fusão nunca deve ser enviado para a mão');
    assert.equal(game.players[22].extraDeck.length, 1);
    assert.equal(game.players[22].extraDeck[0].instanceId, 'fusion-bounce-target');
    assert.equal(game.players[22].extraDeck[0].name, 'Fusão devolvida');
    assert.equal('summonMethod' in game.players[22].extraDeck[0], false, 'estado temporário da invocação deve ser limpo');
  }
  {
    const game = fixture();
    game.players[11].field.monsters[0] = { ...card(98004, 'Armed Ninja', 'Flip Effect Monster', { atk: 300, def: 300 }), ownerId: 11, instanceId: 'ninja', faceDown: true, position: 'defense' };
    game.players[22].field.spells[0] = { ...spell(98005, 'Magia rival'), ownerId: 22, instanceId: 'spell-to-destroy', faceDown: true };
    assert.equal(applyAction(game, 11, { type: 'SET_POSITION', slot: 0, position: 'attack' }).ok, true);
    assert.equal(game.pendingChoice?.type, 'flip_target');
    const target = game.pendingChoice.candidates.find(candidate => candidate.card.instanceId === 'spell-to-destroy');
    assert.ok(target);
    assert.equal(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: target.choiceId }).ok, true);
    assert.equal(game.players[22].field.spells[0], null);
  }
  {
    const game = fixture();
    game.players[11].field.monsters[0] = { ...card(98006, 'Reaper of the Cards', 'Flip Effect Monster', { atk: 1380, def: 1930 }), ownerId: 11, instanceId: 'reaper', faceDown: true, position: 'defense' };
    game.players[22].field.spells[0] = { ...spell(98007, 'Armadilha rival', 'Trap Card'), ownerId: 22, instanceId: 'trap-to-destroy', faceDown: true, setTurn: 1 };
    assert.equal(applyAction(game, 11, { type: 'SET_POSITION', slot: 0, position: 'attack' }).ok, true);
    assert.equal(game.pendingChoice?.type, 'flip_target');
    const target = game.pendingChoice.candidates.find(candidate => candidate.card.instanceId === 'trap-to-destroy');
    assert.ok(target);
    assert.equal(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: target.choiceId }).ok, true);
    assert.equal(game.players[22].field.spells[0], null);
  }
});

test('Yugi: Trap Master revela uma Magia colocada apenas ao seu controlador e não a destrói', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(98008, 'Trap Master', 'Flip Effect Monster', { atk: 500, def: 1100 }),
    ownerId: 11, instanceId: 'trap-master-private', faceDown: true, position: 'defense', setTurn: 1 };
  game.players[22].field.spells[0] = { ...spell(98009, 'Magia secreta', 'Spell Card'), ownerId: 22,
    instanceId: 'set-spell-private', faceDown: true, setTurn: 1 };
  assert.equal(applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 0 }).ok, true);
  const pending = game.pendingChoice;
  assert.equal(pending?.type, 'flip_target');
  const target = pending.candidates.find(candidate => candidate.card.instanceId === 'set-spell-private');
  assert.ok(target);
  assert.equal(viewFor(game, 11).pendingChoice.candidates.find(candidate => candidate.choiceId === target.choiceId).hidden, true,
    'a identidade do alvo permanece oculta até o resultado do efeito');
  assert.equal(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: target.choiceId }).ok, true);
  assert.equal(game.players[22].field.spells[0].faceDown, true);
  assert.equal(game.players[22].graveyard.some(item => item.instanceId === 'set-spell-private'), false);
  const controllerLog = viewFor(game, 11).log.map(entry => entry.message || '').join('\n');
  const opponentLog = viewFor(game, 22).log.map(entry => entry.message || '').join('\n');
  assert.match(controllerLog, /Magia secreta/);
  assert.doesNotMatch(opponentLog, /Magia secreta/, 'o nome inspecionado não pode vazar para o oponente');
  assert.match(opponentLog, /revelou uma carta colocada/);
});

test('LOB: em batalha o monstro é revelado, a batalha calcula destruição primeiro e o Efeito de Virar abre alvo depois', () => {
  const game = fixture();
  game.phase = 'BATTLE';
  game.activePlayerId = 11;
  game.players[11].field.monsters[0] = { ...card(99001, 'Atacante forte', 'Normal Monster', { atk: 1900, def: 1200 }), ownerId: 11, instanceId: 'battle-attacker', position: 'attack', hasAttacked: false };
  game.players[22].field.monsters[0] = { ...card(98002, 'Hane-Hane', 'Flip Effect Monster', { atk: 450, def: 500 }), ownerId: 22, instanceId: 'battle-hane', faceDown: true, position: 'defense' };
  game.players[22].field.monsters[1] = { ...card(99002, 'Alvo escolhido depois da batalha'), ownerId: 22, instanceId: 'post-battle-target', position: 'attack' };
  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].field.monsters[0], null, 'o Hane-Hane é destruído pela batalha antes do efeito');
  assert.ok(game.players[22].graveyard.some(item => item.instanceId === 'battle-hane'));
  assert.ok(game.players[11].field.monsters[0], 'o atacante continua no campo após vencer a batalha contra DEF');
  assert.equal(game.players[22].lifePoints, 8000, 'batalha contra monstro em Defesa não causa dano');
  assert.equal(game.pendingChoice?.type, 'flip_target', 'o efeito ainda dispara mesmo se o monstro for destruído pela batalha');
  assert.equal(game.pendingChoice.playerId, 22);
  const chosen = game.pendingChoice.candidates.find(candidate => candidate.card.instanceId === 'post-battle-target');
  assert.ok(chosen, 'o painel apresenta o outro monstro como alvo válido');
  const response = applyAction(game, 22, { type: 'RESOLVE_PENDING_CHOICE', choiceId: chosen.choiceId });
  assert.equal(response.ok, true, response.reason);
  assert.equal(game.players[22].field.monsters[1], null);
  assert.ok(game.players[22].hand.some(item => item.instanceId === 'post-battle-target'));
});

test('LOB: reunir as cinco partes de Exodia encerra o duelo', () => {
  const pieces = [
    card(33396948, 'Exodia the Forbidden One'), card(44519536, 'Left Arm of the Forbidden One'),
    card(7902349, 'Left Leg of the Forbidden One'), card(70903634, 'Right Arm of the Forbidden One'),
    card(8124921, 'Right Leg of the Forbidden One')
  ];
  const opponents = Array.from({ length: 5 }, (_, i) => card(98020 + i, `Carta adversária ${i}`));
  const game = createGame({ duelId: 1201, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: pieces, deck2: opponents });
  assert.equal(game.status, 'finished');
  assert.equal(game.winnerId, 11);
  assert.equal(game.winCondition, 'EXODIA');
  assert.match(game.finishReason, /Exodia/);
  const winnerView = viewFor(game, 11);
  const opponentView = viewFor(game, 22);
  const expectedRevealOrder = [33396948, 44519536, 70903634, 7902349, 8124921];
  assert.deepEqual(winnerView.exodiaReveal.map(piece => Number(piece.id)), expectedRevealOrder);
  assert.deepEqual(opponentView.exodiaReveal.map(piece => Number(piece.id)), expectedRevealOrder,
    'as cinco peças da condição de vitória são reveladas aos dois duelistas');
  assert.deepEqual(opponentView.players['11'].hand, [], 'a vitória não expõe as outras cartas da mão vencedora');
});

test('LOB: Buraco Armadilha não responde à Invocação por Virar', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(98030, 'Reaper of the Cards', 'Flip Effect Monster', { atk: 1380, def: 1930 }), ownerId: 11, instanceId: 'flip-summon-reaper', faceDown: true, position: 'defense' };
  game.players[22].field.spells[0] = { ...spell(4206964, 'Trap Hole', 'Trap Card'), ownerId: 22, instanceId: 'trap-hole-flip', faceDown: true, setTurn: 1 };
  const flip = applyAction(game, 11, { type: 'SET_POSITION', slot: 0, position: 'attack' });
  assert.equal(flip.ok, true, flip.reason);
  assert.equal(game.chain, null, 'Trap Hole não abre uma corrente em resposta à Invocação por Virar');
  assert.equal(game.players[11].field.monsters[0]?.instanceId, 'flip-summon-reaper', 'o monstro que foi Invocado por Virar permanece no campo');
  assert.equal(game.players[11].field.monsters[0]?.faceDown, false);
  assert.equal(game.players[22].field.spells[0]?.instanceId, 'trap-hole-flip', 'Trap Hole não foi ativada nem consumida');
  assert.equal(game.pendingChoice?.effectKey, 'reaper_of_the_cards', 'o próprio Efeito de Virar do Reaper pode abrir sua escolha sem ativar Trap Hole');
});

test('LOB: Buraco Armadilha não responde a uma Colocação Normal em Defesa com a face para baixo', () => {
  const game = fixture();
  const monster = { ...card(98031, 'Monstro colocado', 'Normal Monster', { atk: 1500, def: 1200 }), ownerId: 11, instanceId: 'normal-set-monster' };
  game.players[11].hand = [monster];
  game.players[22].field.spells[0] = { ...spell(4206964, 'Trap Hole', 'Trap Card'), ownerId: 22, instanceId: 'trap-hole-set', faceDown: true, setTurn: 1 };
  const set = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'defense' });
  assert.equal(set.ok, true, set.reason);
  assert.equal(game.chain, null, 'Colocar um monstro com a face para baixo não abre a janela de Trap Hole');
  assert.equal(game.players[11].field.monsters[0]?.instanceId, 'normal-set-monster');
  assert.equal(game.players[11].field.monsters[0]?.faceDown, true);
  assert.equal(game.players[22].field.spells[0]?.instanceId, 'trap-hole-set');
});


test('MRD: Tremendous Fire causa 1000 de dano a cada duelista', () => {
  const game = fixture();
  const result = activateHand(game, 46918794, 'Tremendous Fire');
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, 7000);
  assert.equal(game.players[22].lifePoints, 7000);
  assert.ok(game.players[11].graveyard.some(item => item.name === 'Tremendous Fire'));
  assert.equal(hasValidatedEffect({ id: 46918794, name: 'Tremendous Fire', card_type: 'Spell Card' }), true);
});


test('MRD: Time Wizard resolve cara contra o campo rival e coroa contra o próprio campo', () => {
  const originalRandom = Math.random;
  try {
    const game = fixture();
    game.players[11].field.monsters[0] = { ...card(71625222, 'Time Wizard'), ownerId: 11, instanceId: 'time-wizard', faceDown: false };
    game.players[22].field.monsters[1] = { ...card(93001, 'Rival A', 'Normal Monster', { atk: 1800 }), ownerId: 22, instanceId: 'rival-a', faceDown: false };
    game.players[22].field.monsters[2] = { ...card(93002, 'Rival B', 'Normal Monster', { atk: 1000 }), ownerId: 22, instanceId: 'rival-b', faceDown: false };
    Math.random = () => 0.1;
    const heads = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
    assert.equal(heads.ok, true, heads.reason);
    assert.equal(game.players[22].lifePoints, 8000, 'acertar a moeda não causa dano ao oponente');
    assert.equal(game.players[11].lifePoints, 8000, 'acertar a moeda não causa dano ao controlador');
    assert.equal(game.players[22].field.monsters[1], null);
    assert.equal(game.players[22].field.monsters[2], null);
    assert.equal(hasValidatedEffect({ id: 71625222, name: 'Time Wizard', card_type: 'Effect Monster' }), true);

    const tailsGame = fixture();
    tailsGame.players[11].field.monsters[0] = { ...card(71625222, 'Time Wizard'), ownerId: 11, instanceId: 'time-wizard-2', faceDown: false };
    tailsGame.players[11].field.monsters[1] = { ...card(93003, 'Meu monstro', 'Normal Monster', { atk: 1400 }), ownerId: 11, instanceId: 'own-a', faceDown: false };
    Math.random = () => 0.9;
    const tails = applyAction(tailsGame, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
    assert.equal(tails.ok, true, tails.reason);
    assert.equal(tailsGame.players[11].lifePoints, 6700);
    assert.equal(tailsGame.players[11].field.monsters[1], null);
  } finally { Math.random = originalRandom; }
});
