const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');

function card(id, name, type = 'Effect Monster', atk = 1200, level = 4) {
  return { id, name, type, atk, def: 900, level, imageUrl: null, description: '' };
}
function fixture(deckA, deckB) {
  const game = createGame({ duelId: 77, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  // Os testes de jogadas partem da Fase Principal, salvo quando explicitam outra fase.
  game.phase = 'MAIN1';
  return game;
}


test('Magias Rápidas e Armadilhas colocadas em turnos anteriores podem ser ativadas na própria Fase de Batalha', () => {
  const game = fixture([card(5318639, 'Mystical Space Typhoon', 'Spell Card', 0)], [card(11, 'Rival')]);
  const player = game.players[11];
  const rival = game.players[22];
  game.phase = 'BATTLE';
  player.field.spells[0] = { ...card(5318639, 'Mystical Space Typhoon', 'Spell Card', 0), ownerId: 11,
    instanceId: 'mst-battle', faceDown: true, activated: false, setTurn: game.turn - 1 };
  rival.field.spells[0] = { ...card(999, 'Alvo colocado', 'Spell Card', 0), ownerId: 22, faceDown: true, setTurn: game.turn - 1 };
  const quick = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0,
    target: { ownerId: 22, zone: 'spell', slot: 0 } });
  assert.equal(quick.ok, true, quick.reason);
  assert.equal(game.log.some(entry => /ativou Mystical Space Typhoon/.test(entry.message || '')), true);

  const trapGame = fixture([card(97077563, 'Call of the Haunted', 'Trap Card', 0)], [card(11, 'Rival')]);
  trapGame.phase = 'BATTLE';
  const trapPlayer = trapGame.players[11];
  trapPlayer.graveyard.push({ ...card(42, 'Normal Monster'), ownerId: 11 });
  trapPlayer.field.spells[0] = { ...card(97077563, 'Call of the Haunted', 'Trap Card', 0), ownerId: 11,
    instanceId: 'call-battle', faceDown: true, activated: false, setTurn: trapGame.turn - 1 };
  const trap = applyAction(trapGame, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0 });
  assert.equal(trap.ok, true, trap.reason);
});

test('Magia Rápida da mão pode ser ativada na Fase de Batalha do próprio turno com zona livre', () => {
  const game = fixture([card(5318639, 'Mystical Space Typhoon', 'Spell Card', 0)], [card(11, 'Rival')]);
  const player = game.players[11];
  const rival = game.players[22];
  game.turn = 2;
  game.phase = 'BATTLE';
  game.activePlayerId = 11;
  player.hand = [{ ...card(5318639, 'Mystical Space Typhoon', 'Spell Card', 0), race: 'Quick-Play', ownerId: 11, instanceId: 'mst-hand-battle' }];
  rival.field.spells[0] = { ...card(9001, 'Alvo colocado', 'Trap Card', 0), ownerId: 22, instanceId: 'mst-battle-target', faceDown: true, setTurn: 1 };

  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 22, zone: 'spell', slot: 0, instanceId: 'mst-battle-target' } });
  assert.equal(result.ok, true, result.reason);
  assert.equal(player.hand.length, 0, 'a Magia Rápida sai da mão ao ser ativada');
  assert.equal(rival.field.spells[0], null, 'o efeito de Mystical Space Typhoon resolve normalmente');
  assert.ok(player.graveyard.some(item => item.instanceId === 'mst-hand-battle'));
});

test('Magia Rápida da mão na Batalha exige Zona de Magias/Armadilhas livre e o próprio turno', () => {
  const full = fixture([card(5318639, 'Mystical Space Typhoon', 'Spell Card', 0)], [card(11, 'Rival')]);
  full.turn = 2; full.phase = 'BATTLE'; full.activePlayerId = 11;
  full.players[11].hand = [{ ...card(5318639, 'Mystical Space Typhoon', 'Spell Card', 0), race: 'Quick-Play', ownerId: 11, instanceId: 'mst-no-zone' }];
  full.players[11].field.spells = Array.from({ length: 5 }, (_, slot) => ({ ...card(9900 + slot, `Zona ocupada ${slot}`, 'Trap Card', 0), ownerId: 11, faceDown: true, setTurn: 1 }));
  const noZone = applyAction(full, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 22, zone: 'spell', slot: 0 } });
  assert.equal(noZone.ok, false);
  assert.match(noZone.reason, /Zonas de Magias\/Armadilhas estão ocupadas/);
  assert.equal(full.players[11].hand.length, 1);

  const opponentTurn = fixture([card(5318639, 'Mystical Space Typhoon', 'Spell Card', 0)], [card(11, 'Rival')]);
  opponentTurn.turn = 2; opponentTurn.phase = 'BATTLE'; opponentTurn.activePlayerId = 22;
  opponentTurn.players[11].hand = [{ ...card(5318639, 'Mystical Space Typhoon', 'Spell Card', 0), race: 'Quick-Play', ownerId: 11, instanceId: 'mst-opponent-turn' }];
  const blocked = applyAction(opponentTurn, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 22, zone: 'spell', slot: 0 } });
  assert.equal(blocked.ok, false);
  assert.equal(opponentTurn.players[11].hand.length, 1);
});

test('Armadilha de resposta a ataque não pode ser iniciada fora do evento correspondente', () => {
  const game = fixture([card(44095762, 'Mirror Force', 'Trap Card', 0)], [card(11, 'Rival')]);
  game.phase = 'BATTLE';
  game.players[11].field.spells[0] = { ...card(44095762, 'Mirror Force', 'Trap Card', 0), ownerId: 11,
    faceDown: true, activated: false, setTurn: game.turn - 1 };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0 });
  assert.equal(result.ok, false);
});

test('Magia Rápida ou Armadilha colocada no turno atual não pode ser ativada na Fase de Batalha', () => {
  const game = fixture([card(5318639, 'Mystical Space Typhoon', 'Spell Card', 0)], [card(11, 'Rival')]);
  game.phase = 'BATTLE';
  game.players[11].field.spells[0] = { ...card(5318639, 'Mystical Space Typhoon', 'Spell Card', 0), ownerId: 11,
    faceDown: true, activated: false, setTurn: game.turn };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0,
    target: { ownerId: 22, zone: 'spell', slot: 0 } });
  assert.equal(result.ok, false);
});

test('a arena recebe as fotos salvas dos dois duelistas sem expor a mão adversária', () => {
  const game = createGame({ duelId: 78,
    user1: { id: 11, username: 'Alice', avatarUrl: '/uploads/avatars/alice-123.jpg' },
    user2: { id: 22, username: 'Bruno', avatarUrl: '/uploads/avatars/bruno-456.webp' },
    deck1: [card(1, 'A')], deck2: [card(11, 'B')] });
  const view = viewFor(game, 11);
  assert.equal(view.players['11'].avatarUrl, '/uploads/avatars/alice-123.jpg');
  assert.equal(view.players['22'].avatarUrl, '/uploads/avatars/bruno-456.webp');
  assert.deepEqual(view.players['22'].hand, []);
});

test('inicia o duelo com cinco cartas e mantém a mão adversária privada', () => {
  const game = fixture(Array.from({ length: 40 }, (_, i) => card(i + 1, `A${i}`)), Array.from({ length: 40 }, (_, i) => card(i + 101, `B${i}`)));
  assert.equal(game.players[11].hand.length, 5);
  assert.equal(game.players[11].deck.length, 35);
  const view = viewFor(game, 11);
  assert.equal(view.players['22'].hand.length, 0);
  assert.equal(view.players['22'].handCount, 5);
  assert.equal(view.players['11'].hand.length, 5);
  assert.equal(view.exodiaReveal, null, 'nenhuma peça deve ser revelada enquanto o duelo estiver ativo');
  assert.equal(game.phase, 'MAIN1', 'DP e SP devem passar automaticamente no início do duelo');
});

test('valida jogador da vez e permite só uma Invocação Normal por turno', () => {
  const game = fixture([card(1, 'Mago A'), card(2, 'Mago B'), card(3, 'Mago C'), card(4, 'Mago D'), card(5, 'Mago E')], [card(11, 'Rival A')]);
  assert.equal(applyAction(game, 22, { type: 'END_TURN' }).ok, false);
  assert.equal(applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' }).ok, true);
  const second = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(second.ok, false);
  assert.match(second.reason, /Invocação Normal/);
});

test('invocação por tributo libera a zona do tributo e envia o material ao Cemitério', () => {
  const cards = [card(1, 'Monstro nível 5', 'Effect Monster', 2000, 5), card(2, 'Mago nível 4'), card(3, 'Guerreiro nível 4'), card(4, 'Dragão nível 4'), card(5, 'Fada nível 4')];
  const game = fixture(cards, [card(11, 'Rival')]);
  const p = game.players[11];
  p.field.monsters[3] = { ...card(40, 'Tributo'), ownerId: 11, hasAttacked: false };
  const index = p.hand.findIndex(c => c.id === 1);
  assert.notEqual(index, -1);
  const result = applyAction(game, 11, { type: 'SUMMON', handIndex: index, tributeSlots: [3], position: 'attack' });
  assert.equal(result.ok, true);
  assert.equal(p.graveyard[0].id, 40);
  assert.equal(p.field.monsters.find(monster => monster && monster.id === 1).id, 1);
});

test('um ataque direto recusado não consome a ação de ataque', () => {
  const game = fixture([card(1, 'Atacante')], [card(11, 'Defensor')]);
  game.players[11].field.monsters[0] = { ...card(1, 'Atacante'), hasAttacked: false, ownerId: 11 };
  game.players[22].field.monsters[0] = { ...card(11, 'Defensor', 'Effect Monster', 700), hasAttacked: false, ownerId: 22 };
  game.phase = 'BATTLE';
  const rejected = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(rejected.ok, false);
  assert.equal(game.players[11].field.monsters[0].hasAttacked, false);
  assert.equal(game.players[22].lifePoints, 8000);
});

test('ataque reduz pontos de vida e encerra o duelo ao chegar a zero', () => {
  const game = fixture([card(1, 'Atacante', 'Effect Monster', 9000)], [card(11, 'Defensor')]);
  game.players[11].field.monsters[0] = { ...card(1, 'Atacante', 'Effect Monster', 9000), hasAttacked: false, ownerId: 11 };
  game.phase = 'BATTLE';
  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(result.ok, true);
  assert.equal(game.status, 'finished');
  assert.equal(game.winnerId, 11);
});

test('colocar Magia/Armadilha oculta a carta para o oponente', () => {
  const game = fixture([card(9, 'Magia teste', 'Spell Card', 0)], [card(11, 'Rival')]);
  assert.equal(applyAction(game, 11, { type: 'SET', handIndex: 0 }).ok, true);
  const ownView = viewFor(game, 11);
  const otherView = viewFor(game, 22);
  assert.equal(ownView.players['11'].field.spells[0].name, 'Magia teste');
  assert.equal(otherView.players['11'].field.spells[0].hidden, true);
});


test('invoca em posição de Defesa quando escolhida e bloqueia ataques dessa posição', () => {
  const game = fixture([card(1, 'Guardião')], [card(11, 'Rival')]);
  const result = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'defense' });
  assert.equal(result.ok, true);
  const monster = game.players[11].field.monsters.find(Boolean);
  assert.equal(monster.position, 'defense');
  game.phase = 'BATTLE';
  const attack = applyAction(game, 11, { type: 'ATTACK', attackerSlot: game.players[11].field.monsters.indexOf(monster), targetSlot: null });
  assert.equal(attack.ok, false);
  assert.match(attack.reason, /posição de Defesa/);
});

test('quando o ATK atacante é menor que a DEF, o atacante recebe dano pela diferença e os dois monstros sobrevivem', () => {
  const game = fixture([card(1, 'Atacante', 'Effect Monster', 1500)], [card(11, 'Guardião', 'Effect Monster', 500)]);
  const attacker = { ...card(1, 'Atacante', 'Effect Monster', 1500), position: 'attack', hasAttacked: false, ownerId: 11 };
  const defender = { ...card(11, 'Guardião', 'Effect Monster', 500), def: 2000, position: 'defense', hasAttacked: false, ownerId: 22 };
  game.players[11].field.monsters[0] = attacker;
  game.players[22].field.monsters[0] = defender;
  game.phase = 'BATTLE';
  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(result.ok, true);
  assert.equal(game.players[11].lifePoints, 7500);
  assert.equal(game.players[22].lifePoints, 8000);
  assert.equal(game.players[11].field.monsters[0].id, 1);
  assert.equal(game.players[22].field.monsters[0].id, 11);
});

test('posição só pode ser alterada se monstro ainda não atacou, não foi invocado neste turno e não mudou antes', () => {
  const game = fixture([card(1, 'Mago')], [card(11, 'Rival')]);
  const player = game.players[11];
  player.field.monsters[0] = { ...card(40, 'Monstro no campo'), position: 'attack', hasAttacked: false, summonedThisTurn: false, positionChangedThisTurn: false, ownerId: 11 };
  assert.equal(applyAction(game, 11, { type: 'SET_POSITION', slot: 0, position: 'defense' }).ok, true);
  assert.equal(player.field.monsters[0].position, 'defense');
  assert.equal(applyAction(game, 11, { type: 'SET_POSITION', slot: 0, position: 'attack' }).ok, false);
});


test('não permite atacar fora da Fase de Batalha nem invocar fora da Fase Principal', () => {
  const game = fixture([card(1, 'Atacante')], [card(11, 'Rival')]);
  game.phase = 'STANDBY';
  const summon = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(summon.ok, false);
  assert.match(summon.reason, /Fase Principal/);
  game.players[11].field.monsters[0] = { ...card(40, 'Monstro'), position: 'attack', hasAttacked: false, ownerId: 11 };
  const attack = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(attack.ok, false);
  assert.match(attack.reason, /Fase de Batalha/);
});

test('DP e SP são automáticas e o jogador inicial não pode escolher BP no primeiro turno', () => {
  const cards1 = Array.from({ length: 40 }, (_, i) => card(i + 1, `A${i}`));
  const cards2 = Array.from({ length: 40 }, (_, i) => card(i + 101, `B${i}`));
  const game = createGame({ duelId: 91, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: cards1, deck2: cards2 });
  assert.equal(game.phase, 'MAIN1');
  assert.equal(applyAction(game, 11, { type: 'SELECT_PHASE', phase: 'BATTLE' }).ok, false);
  assert.equal(applyAction(game, 11, { type: 'SELECT_PHASE', phase: 'MAIN2' }).ok, true);
  assert.equal(game.phase, 'MAIN2');
  assert.equal(applyAction(game, 11, { type: 'END_TURN' }).ok, true);
  assert.equal(game.activePlayerId, 22);
  assert.equal(game.turn, 2);
  assert.equal(game.phase, 'MAIN1');
  assert.equal(game.players[22].hand.length, 6, 'o jogador seguinte compra automaticamente uma carta');
  assert.match(game.log.at(-1).message, /DP e SP passaram automaticamente/);
});

test('clicar numa fase futura salta as fases anteriores, mas não permite voltar', () => {
  const cards1 = Array.from({ length: 40 }, (_, i) => card(i + 1, `A${i}`));
  const cards2 = Array.from({ length: 40 }, (_, i) => card(i + 101, `B${i}`));
  const game = createGame({ duelId: 92, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: cards1, deck2: cards2 });
  game.turn = 2;
  assert.equal(applyAction(game, 11, { type: 'SELECT_PHASE', phase: 'BATTLE' }).ok, true);
  assert.equal(game.phase, 'BATTLE');
  assert.equal(applyAction(game, 11, { type: 'SELECT_PHASE', phase: 'MAIN1' }).ok, false);
  assert.equal(applyAction(game, 11, { type: 'SELECT_PHASE', phase: 'MAIN2' }).ok, true);
  assert.equal(game.phase, 'MAIN2');
  assert.equal(applyAction(game, 11, { type: 'SELECT_PHASE', phase: 'END' }).ok, true);
  assert.equal(game.phase, 'MAIN1');
  assert.equal(game.activePlayerId, 22);
  assert.equal(game.turn, 3);
});


test('dano recebido ao atacar Defesa pode encerrar o duelo em favor do defensor', () => {
  const game = fixture([card(1, 'Atacante', 'Effect Monster', 1500)], [card(11, 'Guardião', 'Effect Monster', 500)]);
  game.players[11].lifePoints = 200;
  game.players[11].field.monsters[0] = { ...card(1, 'Atacante', 'Effect Monster', 1500), position: 'attack', hasAttacked: false, ownerId: 11 };
  game.players[22].field.monsters[0] = { ...card(11, 'Guardião', 'Effect Monster', 500), def: 2000, position: 'defense', hasAttacked: false, ownerId: 22 };
  game.phase = 'BATTLE';
  assert.equal(applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 }).ok, true);
  assert.equal(game.players[11].lifePoints, -300);
  assert.equal(game.status, 'finished');
  assert.equal(game.winnerId, 22);
});

test('Invocação Especial respeita auto-invocação e condição de campo', () => {
  const game = fixture([card(1, 'Dragão Cibernético', 'Effect Monster', 2100, 5)], [card(11, 'Rival')]);
  const player = game.players[11];
  player.hand = [{ ...card(70095154, 'Cyber Dragon', 'Effect Monster', 2100, 5), description: 'If your opponent controls a monster, and you control no monsters, you can Special Summon this card (from your hand).' }];
  const withoutOpponentMonster = applyAction(game, 11, { type: 'SPECIAL_SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(withoutOpponentMonster.ok, false);
  game.players[22].field.monsters[0] = { ...card(20, 'Monstro rival'), position: 'attack', ownerId: 22 };
  const success = applyAction(game, 11, { type: 'SPECIAL_SUMMON', handIndex: 0, position: 'defense' });
  assert.equal(success.ok, true);
  assert.equal(player.field.monsters[0].position, 'defense');
  assert.equal(player.normalSummoned, false, 'Invocação Especial não consome a Invocação Normal');
});

test('Invocação Especial genérica é recusada quando a descrição não declara auto-invocação', () => {
  const game = fixture([card(1, 'Monstro comum')], [card(11, 'Rival')]);
  game.players[11].hand = [{ ...card(2, 'Monstro comum'), description: 'When this card is summoned, draw 1 card.' }];
  const result = applyAction(game, 11, { type: 'SPECIAL_SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(result.ok, false);
  assert.match(result.reason, /auto-invocação/);
});

test('Invocação-Fusão consome Magia e materiais válidos e remove o Fusion do Extra Deck', () => {
  const game = fixture([card(1, 'X'), card(2, 'Y')], [card(11, 'Rival')]);
  const player = game.players[11];
  const fusion = { ...card(100, 'Blue-Eyes Ultimate Dragon', 'Fusion Monster', 4500, 12), description: '3 "Blue-Eyes White Dragon"\nMust be Fusion Summoned.' };
  player.extraDeck = [fusion];
  player.hand = [
    { ...card(50, 'Polymerization', 'Spell Card', 0, 0), description: 'Fusion Summon 1 Fusion Monster from your Extra Deck, using monsters from your hand or field as Fusion Material.' },
    card(51, 'Blue-Eyes White Dragon', 'Normal Monster', 3000, 8),
    card(52, 'Blue-Eyes White Dragon', 'Normal Monster', 3000, 8),
    card(53, 'Blue-Eyes White Dragon', 'Normal Monster', 3000, 8)
  ];
  const result = applyAction(game, 11, { type: 'FUSION_SUMMON', extraIndex: 0, fusionSpellHandIndex: 0,
    materials: [{ source: 'hand', index: 1 }, { source: 'hand', index: 2 }, { source: 'hand', index: 3 }], position: 'attack' });
  assert.equal(result.ok, true);
  assert.equal(player.extraDeck.length, 0);
  assert.equal(player.field.monsters[0].name, 'Blue-Eyes Ultimate Dragon');
  assert.equal(player.field.monsters[0].summonMethod, 'fusion');
  assert.equal(player.graveyard.length, 4, 'Magia e três materiais vão ao Cemitério');
  assert.equal(player.hand.length, 0);
});

test('Invocação-Fusão recusa receita e materiais incompatíveis', () => {
  const game = fixture([card(1, 'X')], [card(11, 'Rival')]);
  const player = game.players[11];
  player.extraDeck = [{ ...card(100, 'Dark Paladin', 'Fusion Monster', 2900, 8), description: '"Dark Magician" + "Buster Blader"\nMust be Fusion Summoned.' }];
  player.hand = [
    { ...card(50, 'Polymerization', 'Spell Card', 0, 0), description: 'Fusion Summon 1 Fusion Monster from your Extra Deck, using monsters from your hand or field as Fusion Material.' },
    card(51, 'Blue-Eyes White Dragon', 'Normal Monster', 3000, 8),
    card(52, 'Blue-Eyes White Dragon', 'Normal Monster', 3000, 8)
  ];
  const result = applyAction(game, 11, { type: 'FUSION_SUMMON', extraIndex: 0, fusionSpellHandIndex: 0,
    materials: [{ source: 'hand', index: 1 }, { source: 'hand', index: 2 }], position: 'attack' });
  assert.equal(result.ok, false);
  assert.match(result.reason, /não correspondem à receita/);
  assert.equal(player.extraDeck.length, 1, 'falha não consome carta nem materiais');
});

test('Invocação-Ritual valida Magia, soma de Níveis e envia materiais ao Cemitério', () => {
  const game = fixture([card(1, 'X')], [card(11, 'Rival')]);
  const player = game.players[11];
  player.hand = [
    { ...card(60, 'Black Luster Soldier', 'Ritual Effect Monster', 3000, 8), description: 'Can be Ritual Summoned with Black Luster Ritual.' },
    { ...card(61, 'Black Luster Ritual', 'Spell Card', 0, 0), description: 'This card is used to Ritual Summon "Black Luster Soldier". You must also Tribute monsters from your hand or field whose total Levels equal 8 or more.' },
    card(62, 'High Level Tribute', 'Effect Monster', 2000, 8)
  ];
  const result = applyAction(game, 11, { type: 'RITUAL_SUMMON', ritualMonsterHandIndex: 0, ritualSpellHandIndex: 1,
    materials: [{ source: 'hand', index: 2 }], position: 'defense' });
  assert.equal(result.ok, true);
  assert.equal(player.field.monsters[0].name, 'Black Luster Soldier');
  assert.equal(player.field.monsters[0].position, 'defense');
  assert.equal(player.field.monsters[0].summonMethod, 'ritual');
  assert.equal(player.graveyard.length, 2, 'Magia de Ritual e material vão ao Cemitério');
  assert.equal(player.hand.length, 0);
});

test('Invocação-Ritual não permite materiais com Nível insuficiente', () => {
  const game = fixture([card(1, 'X')], [card(11, 'Rival')]);
  const player = game.players[11];
  player.hand = [
    { ...card(60, 'Black Luster Soldier', 'Ritual Effect Monster', 3000, 8), description: 'Can be Ritual Summoned with Black Luster Ritual.' },
    { ...card(61, 'Black Luster Ritual', 'Spell Card', 0, 0), description: 'This card is used to Ritual Summon "Black Luster Soldier".' },
    card(62, 'Small Tribute', 'Effect Monster', 500, 3)
  ];
  const result = applyAction(game, 11, { type: 'RITUAL_SUMMON', ritualMonsterHandIndex: 0, ritualSpellHandIndex: 1,
    materials: [{ source: 'hand', index: 2 }], position: 'attack' });
  assert.equal(result.ok, false);
  assert.match(result.reason, /precisam somar pelo menos/);
  assert.equal(player.hand.length, 3);
});

test('o estado privado do Extra Deck só expõe as cartas ao próprio duelista', () => {
  const game = createGame({ duelId: 97, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' },
    deck1: Array.from({ length: 40 }, (_, i) => card(i + 1, `A${i}`)), deck2: Array.from({ length: 40 }, (_, i) => card(i + 101, `B${i}`)),
    extraDeck1: [card(901, 'Fusão secreta', 'Fusion Monster')], extraDeck2: [card(902, 'Fusão rival', 'Fusion Monster')] });
  const own = viewFor(game, 11), opponent = viewFor(game, 22);
  assert.equal(own.players['11'].extraDeck[0].name, 'Fusão secreta');
  assert.equal(own.players['22'].extraDeck.length, 0);
  assert.equal(own.players['22'].extraDeckCount, 1);
  assert.equal(opponent.players['22'].extraDeck[0].name, 'Fusão rival');
});

test('monstro invocado em Defesa fica virado para baixo e o adversário só recebe o verso/posição', () => {
  const game = fixture([card(301, 'Guardião Oculto', 'Normal Monster', 1200)], [card(401, 'Rival')]);
  game.turn = 2;
  game.activePlayerId = 11;
  const result = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'defense' });
  assert.equal(result.ok, true, result.reason);
  const slot = game.players[11].field.monsters.findIndex(Boolean);
  const ownCard = game.players[11].field.monsters[slot];
  assert.equal(ownCard.position, 'defense');
  assert.equal(ownCard.faceDown, true);
  const enemyViewCard = viewFor(game, 22).players['11'].field.monsters[slot];
  assert.equal(enemyViewCard.hidden, true);
  assert.equal(enemyViewCard.faceDown, true);
  assert.equal(enemyViewCard.position, 'defense');
  assert.equal(enemyViewCard.name, undefined, 'a identidade da carta fica oculta para o adversário');
});

test('monstro de Defesa é revelado ao ser atacado e o cálculo usa sua DEF', () => {
  const game = fixture([card(302, 'Atacante', 'Normal Monster', 1000)], [card(402, 'Defensor Oculto')]);
  game.turn = 2;
  game.phase = 'BATTLE';
  game.activePlayerId = 11;
  game.players[11].field.monsters[0] = { ...card(302, 'Atacante', 'Normal Monster', 1000), instanceId: 'atk-face-down-test', ownerId: 11, position: 'attack', hasAttacked: false };
  game.players[22].field.monsters[0] = { ...card(402, 'Defensor Oculto', 'Effect Monster', 600), instanceId: 'def-face-down-test', ownerId: 22, position: 'defense', faceDown: true, def: 2000, hasAttacked: false };
  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].field.monsters[0].faceDown, false);
  assert.equal(game.players[22].field.monsters[0].name, 'Defensor Oculto');
  assert.equal(game.players[11].lifePoints, 7000, 'o ATK 1000 bate contra DEF 2000 e causa a diferença de 1000 ao atacante');
  assert.equal(viewFor(game, 11).players['22'].field.monsters[0].hidden, undefined);
});

test('mudar um monstro de Defesa virado para baixo para Ataque o revela', () => {
  const game = fixture([card(303, 'Guardião')], [card(403, 'Rival')]);
  game.turn = 3;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  game.players[11].field.monsters[2] = { ...card(303, 'Guardião'), ownerId: 11, instanceId: 'flip-position-test', position: 'defense', faceDown: true, summonedThisTurn: false, hasAttacked: false, positionChangedThisTurn: false };
  const result = applyAction(game, 11, { type: 'SET_POSITION', slot: 2, position: 'attack' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].field.monsters[2].position, 'attack');
  assert.equal(game.players[11].field.monsters[2].faceDown, false);
});

test('Fase Final abre janela só quando há uma ativação legal e permite ativar uma Armadilha setada', () => {
  const game = fixture([card(97077563, 'Call of the Haunted', 'Trap Card', 0)], [card(501, 'Rival')]);
  game.turn = 2;
  game.phase = 'MAIN2';
  game.activePlayerId = 11;
  const player = game.players[11];
  player.hand = [];
  player.field.spells[0] = { ...card(97077563, 'Call of the Haunted', 'Trap Card', 0), instanceId: 'end-phase-call', ownerId: 11, faceDown: true, setTurn: 1 };
  player.graveyard = [{ ...card(990, 'Monstro do Cemitério', 'Normal Monster', 1300), instanceId: 'end-phase-target', ownerId: 11 }];
  const phaseResult = applyAction(game, 11, { type: 'ADVANCE_PHASE' });
  assert.equal(phaseResult.ok, true, phaseResult.reason);
  assert.equal(game.phase, 'END');
  assert.equal(game.finalPhaseWindow.playerId, 11);
  assert.equal(game.finalPhaseWindow.turnPlayerId, 11);
  assert.equal(game.finalPhaseWindow.turn, 2);
  assert.equal(viewFor(game, 22).finalPhaseWindow.playerId, 11, 'ambos os jogadores recebem o estado da janela');

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0,
    target: { ownerId: 11, zone: 'graveyard', index: 0, instanceId: 'end-phase-target' } });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(player.field.monsters.some(cardOnField => cardOnField?.instanceId === 'end-phase-target'), true);
  assert.equal(game.finalPhaseWindow, null, 'a janela fecha automaticamente quando não restam ativações legais');
  assert.equal(game.activePlayerId, 22, 'após resolver a ativação, o turno segue');
  assert.equal(game.turn, 3);
});

test('Fase Final abre a janela para o oponente quando ele tem uma Magia Rápida colocada', () => {
  const game = fixture([card(9901, 'Carta colocada alvo', 'Trap Card', 0)], [card(5318639, 'Tufão Espacial Místico', 'Spell Card', 0)]);
  game.turn = 2;
  game.phase = 'MAIN2';
  game.activePlayerId = 11;
  game.players[11].hand = [];
  game.players[22].hand = [];
  game.players[11].field.spells[0] = { ...card(9901, 'Carta colocada alvo', 'Trap Card', 0), ownerId: 11, instanceId: 'ep-target-card', faceDown: true, setTurn: 1 };
  game.players[22].field.spells[0] = { ...card(5318639, 'Tufão Espacial Místico', 'Spell Card', 0), ownerId: 22, instanceId: 'opponent-ep-mst', faceDown: true, setTurn: 1 };

  const entered = applyAction(game, 11, { type: 'ADVANCE_PHASE' });
  assert.equal(entered.ok, true, entered.reason);
  assert.equal(game.phase, 'END');
  assert.equal(game.activePlayerId, 11, 'o turno continua sendo do jogador que entrou na Fase Final');
  assert.equal(game.finalPhaseWindow.playerId, 22, 'a janela pertence ao oponente que possui uma ativação válida');
  assert.equal(viewFor(game, 22).finalPhaseWindow.playerId, 22);

  const wrongPlayerPass = applyAction(game, 11, { type: 'FINAL_PHASE_PASS' });
  assert.equal(wrongPlayerPass.ok, false, 'o jogador do turno não pode passar pela janela que pertence ao oponente');

  const activated = applyAction(game, 22, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0,
    target: { ownerId: 11, zone: 'spell', slot: 0, instanceId: 'ep-target-card' } });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(game.players[11].field.spells[0], null, 'a interação do oponente resolve normalmente');
  assert.equal(game.activePlayerId, 22, 'o turno só avança depois de resolvida a janela');
  assert.equal(game.turn, 3);
});

test('passar a janela da Fase Final do jogador ativo entrega prioridade ao oponente com interação legal', () => {
  const game = fixture([card(5318639, 'Tufão Espacial Místico', 'Spell Card', 0)], [card(5318639, 'Tufão Espacial Místico rival', 'Spell Card', 0)]);
  game.turn = 2;
  game.phase = 'MAIN2';
  game.activePlayerId = 11;
  game.players[11].hand = [{ ...card(5318639, 'Tufão Espacial Místico', 'Spell Card', 0), ownerId: 11, instanceId: 'active-hand-mst' }];
  game.players[22].hand = [];
  game.players[11].field.spells[0] = { ...card(9901, 'Alvo colocado', 'Trap Card', 0), ownerId: 11, instanceId: 'active-target', faceDown: true, setTurn: 1 };
  game.players[22].field.spells[0] = { ...card(5318639, 'Tufão Espacial Místico rival', 'Spell Card', 0), ownerId: 22, instanceId: 'rival-set-mst', faceDown: true, setTurn: 1 };

  const entered = applyAction(game, 11, { type: 'ADVANCE_PHASE' });
  assert.equal(entered.ok, true, entered.reason);
  assert.equal(game.finalPhaseWindow.playerId, 11, 'o jogador ativo recebe a primeira prioridade se tiver uma ativação');

  const passed = applyAction(game, 11, { type: 'FINAL_PHASE_PASS' });
  assert.equal(passed.ok, true, passed.reason);
  assert.equal(game.finalPhaseWindow.playerId, 22, 'o oponente recebe a prioridade após o passe');
  assert.equal(game.activePlayerId, 11, 'passar prioridade não encerra nem transfere o turno automaticamente');
});

test('Fase Final encerra automaticamente quando não há respostas e o botão de passar encerra uma janela ativa', () => {
  const noOptions = fixture([card(601, 'Monstro')], [card(701, 'Rival')]);
  noOptions.turn = 2;
  noOptions.phase = 'MAIN2';
  noOptions.activePlayerId = 11;
  noOptions.players[11].hand = [];
  const automatic = applyAction(noOptions, 11, { type: 'ADVANCE_PHASE' });
  assert.equal(automatic.ok, true, automatic.reason);
  assert.equal(noOptions.finalPhaseWindow, null);
  assert.equal(noOptions.activePlayerId, 22);
  assert.equal(noOptions.turn, 3);

  const withOptions = fixture([card(5318639, 'Mystical Space Typhoon', 'Spell Card', 0)], [card(702, 'Rival')]);
  withOptions.turn = 2;
  withOptions.phase = 'MAIN2';
  withOptions.activePlayerId = 11;
  withOptions.players[11].hand = [{ ...card(5318639, 'Mystical Space Typhoon', 'Spell Card', 0), instanceId: 'end-phase-quick-spell', ownerId: 11 }];
  withOptions.players[22].field.spells[0] = { ...card(9901, 'Carta colocada do rival', 'Trap Card', 0), instanceId: 'end-phase-target-spell', ownerId: 22, faceDown: true, setTurn: 1 };
  const opened = applyAction(withOptions, 11, { type: 'ADVANCE_PHASE' });
  assert.equal(opened.ok, true, opened.reason);
  assert.ok(withOptions.finalPhaseWindow);
  const blocked = applyAction(withOptions, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(blocked.ok, false, 'não é permitido fazer outras ações enquanto a janela estiver aberta');
  const passed = applyAction(withOptions, 11, { type: 'FINAL_PHASE_PASS' });
  assert.equal(passed.ok, true, passed.reason);
  assert.equal(withOptions.finalPhaseWindow, null);
  assert.equal(withOptions.activePlayerId, 22);
  assert.equal(withOptions.turn, 3);
});


test('Magia de Campo pode ser baixada virada para baixo e ativada em uma Fase Principal posterior', () => {
  const field = { ...card(59197169, 'Yami', 'Spell Card', 0, 0), race: 'Field' };
  const game = fixture([field], [card(11, 'Rival')]);
  const player = game.players[11];
  const placed = applyAction(game, 11, { type: 'SET', handIndex: 0, faceDown: true });
  assert.equal(placed.ok, true, placed.reason);
  assert.equal(player.field.fieldSpell?.faceDown, true);
  assert.equal(player.field.fieldSpell?.activated, false);
  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_FIELD_SPELL' }).ok, false, 'não pode ativar no mesmo turno em que foi baixada');
  game.turn += 1;
  const activated = applyAction(game, 11, { type: 'ACTIVATE_FIELD_SPELL' });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(player.field.fieldSpell?.faceDown, false);
  assert.equal(player.field.fieldSpell?.activated, true);
});
