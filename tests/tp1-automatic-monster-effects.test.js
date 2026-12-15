'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasImplementedEffect, hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const { CURATED_CARD_IDS } = require('../src/game/card-pool');

function card(id, name, type, options = {}) {
  return {
    id, name, type, card_type: type, atk: options.atk ?? 1000, def: options.def ?? 1000,
    level: options.level ?? 4, race: options.race || 'Warrior', attribute: options.attribute || 'EARTH',
    description: options.description || '', imageUrl: options.imageUrl || null,
    ownerId: options.ownerId ?? null, instanceId: options.instanceId || `tp1-auto-${id}`,
    faceDown: Boolean(options.faceDown), position: options.position || 'attack', ...options
  };
}
function fixture() {
  const deck1 = Array.from({ length: 40 }, (_, index) => card(980000 + index, `Deck A ${index}`, 'Normal Monster'));
  const deck2 = Array.from({ length: 40 }, (_, index) => card(981000 + index, `Deck B ${index}`, 'Normal Monster'));
  const game = createGame({ duelId: 31464, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1, deck2 });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  for (const id of game.playerOrder) {
    const player = game.players[id];
    player.normalSummoned = false;
    player.hand = [];
    player.field.monsters = [null, null, null, null, null];
    player.field.spells = [null, null, null, null, null];
    player.field.fieldSpell = null;
  }
  return game;
}
const TP1_MONSTERS = [
  { id: 76775123, key: 'patrol_robo', name: 'Patrol Robo', type: 'Effect Monster' },
  { id: 42883273, key: 'wodan_the_resident_of_the_forest', name: 'Wodan the Resident of the Forest', type: 'Effect Monster' }
];

test('TP1: Patrol Robo e Wodan têm efeitos implementados, validados e IDs aprovados', () => {
  for (const item of TP1_MONSTERS) {
    const candidate = { id: item.id, name: item.name, card_type: item.type, first_tcg_date: '2002-09-01' };
    assert.equal(getEffectDefinition(candidate)?.key, item.key, `${item.name}: definição de efeito`);
    assert.equal(hasImplementedEffect(candidate), true, `${item.name}: efeito implementado`);
    assert.equal(hasValidatedEffect(candidate), true, `${item.name}: efeito testado`);
    assert.equal(isApprovedGameCard(candidate), true, `${item.name}: carta aprovada para o catálogo`);
    assert.ok(CURATED_CARD_IDS.includes(item.id), `${item.name}: ID na whitelist`);
  }
});

test('TP1: Wodan ganha +100 ATK por cada Planta face-up em qualquer campo, não conta monstros colocados e recalcula dinamicamente', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = card(42883273, 'Wodan the Resident of the Forest', 'Effect Monster', {
    atk: 900, def: 1200, race: 'Warrior', ownerId: 11, instanceId: 'wodan-faceup', faceDown: false
  });
  game.players[11].field.monsters[1] = card(990001, 'Plant A', 'Normal Monster', {
    atk: 500, def: 500, race: 'Plant', ownerId: 11, instanceId: 'plant-a', faceDown: false
  });
  game.players[22].field.monsters[2] = card(990002, 'Plant B', 'Normal Monster', {
    atk: 600, def: 600, race: 'Plant', ownerId: 22, instanceId: 'plant-b', faceDown: false
  });
  game.players[22].field.monsters[3] = card(990003, 'Plant Set', 'Normal Monster', {
    atk: 700, def: 700, race: 'Plant', ownerId: 22, instanceId: 'plant-set', faceDown: true, position: 'defense'
  });

  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].atk, 1100, '2 Plantas face-up = +200 ATK; Planta colocada não conta');
  game.players[22].field.monsters[2] = null;
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].atk, 1000, 'o ATK cai automaticamente quando uma Planta sai do campo');
  game.players[11].field.spells[0] = card(82732705, 'Skill Drain', 'Trap Card', {
    ownerId: 11, instanceId: 'skill-drain-wodan-test', faceDown: false, activated: true, continuous: true
  });
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].atk, 900, 'Skill Drain nega o bônus contínuo do Wodan');
});

test('TP1: o fim do turno abre a Fase de Preparação para Patrol Robo somente quando há carta rival colocada', () => {
  const game = fixture();
  game.phase = 'END';
  game.players[22].field.monsters[0] = card(76775123, 'Patrol Robo', 'Effect Monster', {
    atk: 1100, def: 900, race: 'Machine', ownerId: 22, instanceId: 'patrol-robo-standby-transition', faceDown: false
  });
  game.players[11].field.spells[2] = card(53129443, 'Dark Hole colocada', 'Spell Card', {
    ownerId: 11, instanceId: 'opponent-set-dark-hole', faceDown: true, setTurn: 1
  });

  const ended = applyAction(game, 11, { type: 'END_TURN' });
  assert.equal(ended.ok, true, ended.reason);
  assert.equal(game.activePlayerId, 22);
  assert.equal(game.phase, 'STANDBY', 'o jogo não pula a Fase de Preparação quando Patrol Robo tem alvo possível');
  assert.ok(game.log.some(entry => /Patrol Robo/.test(entry.message || '') && /Fase de Preparação/.test(entry.message || '')));

  const noTarget = fixture();
  noTarget.phase = 'END';
  noTarget.players[22].field.monsters[0] = card(76775123, 'Patrol Robo', 'Effect Monster', {
    atk: 1100, def: 900, race: 'Machine', ownerId: 22, instanceId: 'patrol-robo-no-target', faceDown: false
  });
  assert.equal(applyAction(noTarget, 11, { type: 'END_TURN' }).ok, true);
  assert.equal(noTarget.phase, 'MAIN1', 'sem carta rival colocada, a Preparação é pulada como no fluxo padrão do jogo');
});

test('TP1: Patrol Robo só ativa na Fase de Preparação e revela privadamente uma carta colocada elegível', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = card(76775123, 'Patrol Robo', 'Effect Monster', {
    atk: 1100, def: 900, race: 'Machine', ownerId: 11, instanceId: 'patrol-robo-faceup', faceDown: false
  });
  game.players[22].field.spells[2] = card(53129443, 'Dark Hole', 'Spell Card', {
    ownerId: 22, instanceId: 'set-dark-hole', faceDown: true, setTurn: 1
  });
  const target = { ownerId: 22, zone: 'spell', slot: 2, instanceId: 'set-dark-hole' };

  const wrongPhase = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0, target });
  assert.equal(wrongPhase.ok, false, 'não pode ser ativado na MP1');
  assert.equal(game.players[22].field.spells[2].faceDown, true, 'a carta colocada permanece oculta');

  game.phase = 'STANDBY';
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0, target });
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.chainResolved, true, 'a corrente resolve automaticamente se não houver resposta válida');
  assert.equal(game.players[22].field.spells[2].faceDown, true, 'o alvo permanece colocado após ser olhado');
  assert.equal(game.players[11].field.monsters[0].effectUsedTurn, game.turn, 'o efeito só pode ser usado uma vez no turno');

  const controllerView = viewFor(game, 11);
  assert.equal(controllerView.pendingPrivateCardReveal?.kind, 'private_card_reveal');
  assert.equal(controllerView.pendingPrivateCardReveal?.cards.length, 1);
  assert.equal(controllerView.pendingPrivateCardReveal?.cards[0].name, 'Dark Hole', 'o controlador vê a identidade verdadeira por alguns segundos');
  const opponentView = viewFor(game, 22);
  assert.equal(opponentView.pendingPrivateCardReveal, null, 'o outro duelista não recebe a janela privada de revelação');
  assert.equal(JSON.stringify(opponentView.log).includes('olhou em particular uma carta colocada'), false, 'o log privado não é enviado ao oponente');

  const secondUse = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0, target });
  assert.equal(secondUse.ok, false, 'não pode repetir o efeito no mesmo turno');
});

test('TP1: Patrol Robo rejeita cartas próprias, cartas face-up e alvos que não existem mais', () => {
  const game = fixture();
  game.phase = 'STANDBY';
  game.players[11].field.monsters[0] = card(76775123, 'Patrol Robo', 'Effect Monster', {
    atk: 1100, def: 900, race: 'Machine', ownerId: 11, instanceId: 'patrol-robo-invalid-test', faceDown: false
  });
  game.players[11].field.spells[0] = card(53129443, 'Own Set Dark Hole', 'Spell Card', {
    ownerId: 11, instanceId: 'own-set-card', faceDown: true, setTurn: 1
  });
  game.players[22].field.spells[0] = card(53129443, 'Dark Hole', 'Spell Card', {
    ownerId: 22, instanceId: 'face-up-card', faceDown: false, setTurn: 1
  });
  const ownTarget = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0,
    target: { ownerId: 11, zone: 'spell', slot: 0, instanceId: 'own-set-card' } });
  assert.equal(ownTarget.ok, false, 'não pode olhar carta colocada por si mesmo');
  const faceUpTarget = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0,
    target: { ownerId: 22, zone: 'spell', slot: 0, instanceId: 'face-up-card' } });
  assert.equal(faceUpTarget.ok, false, 'não pode escolher carta face-up');
  const staleTarget = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0,
    target: { ownerId: 22, zone: 'spell', slot: 4, instanceId: 'missing-card' } });
  assert.equal(staleTarget.ok, false, 'alvo removido/inexistente é rejeitado');
  assert.equal(game.players[11].field.monsters[0].effectUsedTurn, undefined, 'falhas não consomem a utilização do efeito');
  assert.equal(game.chain, null, 'alvos inválidos não abrem corrente');
});
