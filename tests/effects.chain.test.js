const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');

function card(id, name, type = 'Effect Monster', opts = {}) {
  return { id, name, type, atk: opts.atk ?? 1200, def: opts.def ?? 900, level: opts.level ?? 4,
    race: opts.race ?? 'Warrior', description: opts.description ?? '', imageUrl: null, ...opts };
}
function fixture() {
  const cardsA = Array.from({ length: 40 }, (_, i) => card(i + 1, `A${i}`));
  const cardsB = Array.from({ length: 40 }, (_, i) => card(i + 101, `B${i}`));
  const game = createGame({ duelId: 901, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: cardsA, deck2: cardsB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  return game;
}
function spell(id, name, type = 'Spell Card', instanceId = `${id}-spell`) {
  return { ...card(id, name, type, { atk: 0, def: 0, level: 0 }), instanceId, ownerId: 11 };
}

async function passToResolve(game, firstPriority = null) {
  if (!game.chain) return;
  const priority = Number(firstPriority ?? game.chain.priorityPlayerId);
  const first = applyAction(game, priority, { type: 'CHAIN_PASS' });
  assert.equal(first.ok, true, first.reason);
}


test('Pote da Ganância é recusado sem consumir a carta quando restam menos de 2 cartas no Deck', () => {
  const game = fixture();
  const p = game.players[11];
  p.hand = [spell(55144522, 'Pot of Greed')];
  p.deck = [card(1501, 'Última carta')];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, false);
  assert.match(result.reason, /pelo menos 2 cartas/);
  assert.equal(p.hand.length, 1);
  assert.equal(p.deck.length, 1);
  assert.equal(game.chain, null);
});

test('monstro revivido por Chamado dos Assombrados destrói a Armadilha ao ser destruído', () => {
  const game = fixture();
  const p = game.players[11];
  p.graveyard = [{ ...card(26202165, 'Sangan', 'Effect Monster', { atk: 1000, def: 600 }), instanceId: 'sangan-for-call', ownerId: 11 }];
  p.deck = [card(1601, 'Alvo de busca', 'Effect Monster', { atk: 1200, def: 1000 })];
  p.field.spells[0] = { ...spell(97077563, 'Call of the Haunted', 'Trap Card', 'linked-call'), ownerId: 11, faceDown: true, setTurn: 1 };
  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0,
    target: { ownerId: 11, zone: 'graveyard', index: 0, instanceId: 'sangan-for-call' } }).ok, true);
  assert.ok(p.field.spells[0], 'a Armadilha permanece no campo');
  const sanganSlot = p.field.monsters.findIndex(Boolean);
  assert.notEqual(sanganSlot, -1);
  p.field.monsters[1] = { ...card(74131780, 'Exiled Force'), instanceId: 'exiled-destroy-call-monster', ownerId: 11, position: 'attack' };
  const destroy = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 1,
    target: { ownerId: 11, zone: 'monster', slot: sanganSlot, instanceId: 'sangan-for-call' } });
  assert.equal(destroy.ok, true, destroy.reason);
  assert.equal(p.field.monsters[sanganSlot], null);
  assert.equal(p.field.spells[0], null, 'a Armadilha vinculada também é destruída');
  assert.ok(p.graveyard.some(item => item.instanceId === 'linked-call'));
  assert.ok(game.pendingChoice && game.pendingChoice.type === 'deck_search', 'Sangan abre a seleção depois da Corrente');
  const viewChoice = viewFor(game, 11).pendingChoice;
  assert.ok(viewChoice.candidates.every(candidate => candidate.ownerLabel === 'SEU DECK'), 'a busca mostra que as cartas pertencem ao Deck do jogador');
  const searchChoice = viewChoice.candidates.find(candidate => Number(candidate.card.id) === 1601);
  assert.ok(searchChoice, 'a carta elegível aparece no painel de escolha');
  assert.equal(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: searchChoice.choiceId }).ok, true);
  assert.ok(p.hand.some(item => Number(item.id) === 1601));
});


test('um monstro vinculado a Chamado dos Assombrados pode ser oferecido como Tributo sem destruir a Armadilha', () => {
  const game = fixture();
  const p = game.players[11];
  p.graveyard = [{ ...card(2001, 'Monstro revivido'), instanceId: 'call-tribute-target', ownerId: 11 }];
  p.field.spells[0] = { ...spell(97077563, 'Call of the Haunted', 'Trap Card', 'call-tribute'), ownerId: 11, faceDown: true, setTurn: 1 };
  const call = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0,
    target: { ownerId: 11, zone: 'graveyard', index: 0, instanceId: 'call-tribute-target' } });
  assert.equal(call.ok, true, call.reason);
  assert.equal(p.field.spells[0].linkedMonsterInstanceId, 'call-tribute-target');
  p.field.monsters[1] = { ...card(2002, 'Segundo Tributo'), instanceId: 'call-second-tribute', ownerId: 11, position: 'attack' };
  p.hand = [{ ...card(2003, 'Monstro de Nível 7', 'Normal Monster', { level: 7 }), instanceId: 'call-tribute-summon', ownerId: 11 }];
  const summon = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack', tributeSlots: [0, 1] });
  assert.equal(summon.ok, true, summon.reason);
  assert.equal(p.field.monsters[0].instanceId, 'call-tribute-summon');
  assert.equal(p.field.spells[0].instanceId, 'call-tribute', 'Call of the Haunted permanece no campo quando o monstro é tributado');
  assert.equal(p.field.spells[0].linkedMonsterInstanceId, undefined, 'o vínculo antigo é removido');
  assert.ok(p.graveyard.some(item => item.instanceId === 'call-tribute-target' && !item.revivedByTrapInstanceId));
});

test('Sangan ativa o gatilho também quando é enviado do campo ao Cemitério como Tributo', () => {
  const game = fixture();
  const p = game.players[11];
  p.field.monsters[0] = { ...card(26202165, 'Sangan', 'Effect Monster', { atk: 1000, def: 600 }), instanceId: 'sangan-tribute', ownerId: 11, position: 'attack' };
  p.field.monsters[1] = { ...card(1701, 'Outro tributo'), instanceId: 'second-tribute', ownerId: 11, position: 'attack' };
  p.hand = [{ ...card(1702, 'Monstro de Nível 7', 'Normal Monster', { level: 7 }), instanceId: 'high-level-summon', ownerId: 11 }];
  p.deck = [card(1703, 'Alvo válido', 'Effect Monster', { atk: 1500, def: 2100 }), card(1704, 'Alvo inválido', 'Effect Monster', { atk: 1501, def: 2200 })];
  const result = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack', tributeSlots: [0, 1] });
  assert.equal(result.ok, true, result.reason);
  assert.equal(p.field.monsters[0].id, 1702);
  assert.ok(p.graveyard.some(item => item.instanceId === 'sangan-tribute'));
  assert.ok(!p.hand.some(item => Number(item.id) === 1703), 'Sangan não deve selecionar automaticamente');
  const eligible = viewFor(game, 11).pendingChoice.candidates.find(candidate => Number(candidate.card.id) === 1703);
  assert.ok(eligible);
  assert.equal(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: eligible.choiceId }).ok, true);
  assert.ok(p.hand.some(item => Number(item.id) === 1703));
  assert.ok(p.deck.some(item => Number(item.id) === 1704));
});

test('Invocar do Cemitério exige Zona de Monstros livre e não revive uma Fusão nunca Invocada corretamente', () => {
  const game = fixture();
  const p = game.players[11];
  p.hand = [spell(83764718, 'Monster Reborn')];
  const improperFusion = { ...card(1801, 'Fusão não invocada', 'Fusion Monster'), instanceId: 'improper-fusion', ownerId: 22 };
  game.players[22].graveyard = [improperFusion];
  let result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 22, zone: 'graveyard', index: 0, instanceId: 'improper-fusion' } });
  assert.equal(result.ok, false);
  assert.match(result.reason, /não pode ser Invocado do Cemitério/);
  assert.equal(p.hand.length, 1);

  game.players[22].graveyard = [{ ...card(1802, 'Monstro comum'), instanceId: 'ordinary-target', ownerId: 22 }];
  p.field.monsters = Array.from({ length: 5 }, (_, index) => ({ ...card(1810 + index, `Campo ${index}`), instanceId: `full-${index}`, ownerId: 11 }));
  result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 22, zone: 'graveyard', index: 0, instanceId: 'ordinary-target' } });
  assert.equal(result.ok, false);
  assert.match(result.reason, /Zona de Monstros livre/);
  assert.equal(p.hand.length, 1);
});

test('Pote da Ganância resolve automaticamente quando o oponente não tem resposta válida', async () => {
  const game = fixture();
  const p = game.players[11];
  p.hand = [spell(55144522, 'Pot of Greed')];
  p.deck = [card(501, 'Compra A'), card(502, 'Compra B'), card(503, 'Compra C')];
  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(game.chain, null, 'não deve abrir uma janela sem respostas disponíveis');
  assert.equal(p.hand.length, 2, 'a compra resolve imediatamente');
  assert.equal(p.deck.length, 1);
  assert.equal(viewFor(game, 22).chain, null, 'o oponente não vê uma janela sem respostas');
  assert.equal(viewFor(game, 22).players['11'].hand.length, 0, 'mão adversária continua privada');
  assert.equal(p.hand.length, 2);
  assert.equal(p.deck.length, 1);
  assert.ok(p.graveyard.some(c => c.id === 55144522));
});

test('Corrente resolve em ordem inversa: Chamado dos Assombrados responde à Magia e revivifica um monstro', async () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [spell(55144522, 'Pot of Greed')];
  a.deck = [card(505, 'A-Draw'), card(506, 'A-Draw 2')];
  const target = { ...card(600, 'Monstro do Cemitério'), instanceId: 'gy-target', ownerId: 22 };
  b.graveyard = [target];
  b.field.spells[0] = { ...spell(97077563, 'Call of the Haunted', 'Trap Card', 'set-call'), ownerId: 22, faceDown: true, setTurn: 1 };
  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }).ok, true);
  const chained = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0,
    target: { ownerId: 22, zone: 'graveyard', index: 0, instanceId: 'gy-target' } });
  assert.equal(chained.ok, true, chained.reason);
  assert.equal(game.chain, null, 'se o jogador seguinte não tem resposta, resolve automaticamente');
  assert.equal(b.field.monsters.filter(Boolean).length, 1);
  assert.equal(b.field.monsters.find(Boolean).name, 'Monstro do Cemitério');
  const call = b.field.spells[0];
  assert.equal(call.id, 97077563, 'Chamado dos Assombrados permanece no campo como Armadilha Contínua');
  assert.equal(call.faceDown, false);
  assert.equal(call.linkedMonsterInstanceId, 'gy-target');
  const revived = b.field.monsters.find(Boolean);
  assert.equal(revived.revivedByTrapInstanceId, 'set-call');
  assert.equal(b.graveyard.some(c => c.id === 97077563), false, 'a Armadilha não vai ao Cemitério ao resolver');
  assert.ok(a.graveyard.some(c => c.id === 55144522), 'a Magia original também vai ao Cemitério');
  assert.equal(a.hand.length, 2, 'a resolução da Magia original compra duas cartas');

  // Uma vez vinculada, remover Call of the Haunted também destrói o monstro revivido.
  a.hand.push(spell(5318639, 'Mystical Space Typhoon'));
  const mst = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 2,
    target: { ownerId: 22, zone: 'spell', slot: 0, instanceId: 'set-call' } });
  assert.equal(mst.ok, true, mst.reason);
  assert.equal(game.chain, null);
  assert.equal(b.field.monsters[0], null, 'remover Chamado dos Assombrados destrói o monstro vinculado');
  assert.equal(b.field.spells[0], null);
  assert.ok(b.graveyard.some(c => c.id === 97077563));
  assert.ok(b.graveyard.some(c => c.instanceId === 'gy-target'));
});

test('Força Espelho abre uma janela ao ataque, destrói monstros atacantes e cancela o combate', async () => {
  const game = fixture();
  game.phase = 'BATTLE';
  const attacker = { ...card(800, 'Atacante', 'Effect Monster', { atk: 2000 }), instanceId: 'attacker', ownerId: 11, position: 'attack', hasAttacked: false };
  game.players[11].field.monsters[0] = attacker;
  game.players[11].field.monsters[1] = { ...card(801, 'Defensor em Defesa', 'Effect Monster', { atk: 900, def: 1900 }), instanceId: 'defense-not-destroyed', ownerId: 11, position: 'defense' };
  game.players[22].field.spells[0] = { ...spell(44095762, 'Mirror Force', 'Trap Card', 'mirror-force'), ownerId: 22, faceDown: true, setTurn: 1 };
  const attack = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(attack.ok, true, attack.reason);
  assert.ok(game.chain, 'ataque aguarda janela de resposta');
  assert.equal(game.players[22].lifePoints, 8000, 'dano ainda não foi aplicado');
  const activateTrap = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(activateTrap.ok, true, activateTrap.reason);
  await passToResolve(game, 11);
  assert.equal(game.chain, null);
  assert.equal(game.players[11].field.monsters[0], null, 'o monstro em Ataque foi destruído');
  assert.equal(game.players[11].field.monsters[1].instanceId, 'defense-not-destroyed', 'a posição de Defesa não é afetada');
  assert.equal(game.players[22].lifePoints, 8000, 'o ataque não causou dano');
  assert.ok(game.players[22].graveyard.some(c => c.id === 44095762));
});

test('Buraco Armadilha pode responder apenas à Invocação Normal em Ataque com a face para cima de monstro com pelo menos 1000 ATK', async () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [{ ...card(910, 'Monstro de 1500 ATK', 'Effect Monster', { atk: 1500 }), instanceId: 'normal-summon', ownerId: 11 }];
  b.field.spells[0] = { ...spell(4206964, 'Trap Hole', 'Trap Card', 'trap-hole'), ownerId: 22, faceDown: true, setTurn: 1 };
  const summoned = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(summoned.ok, true, summoned.reason);
  assert.ok(game.chain);
  assert.equal(a.field.monsters[0].name, 'Monstro de 1500 ATK');
  assert.equal(game.chain.context.position, 'attack');
  assert.equal(game.chain.context.faceDown, false);
  assert.equal(applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 }).ok, true);
  await passToResolve(game, 11);
  assert.equal(a.field.monsters[0], null);
  assert.ok(a.graveyard.some(c => c.instanceId === 'normal-summon'));
});

test('Monstro Renascido valida alvo e recupera um monstro do Cemitério ao resolver', async () => {
  const game = fixture();
  const p = game.players[11], other = game.players[22];
  p.hand = [spell(83764718, 'Monster Reborn')];
  other.graveyard = [{ ...card(920, 'Alvo do outro Cemitério'), instanceId: 'revive-target', ownerId: 22 }];
  const activate = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 22, zone: 'graveyard', index: 0, instanceId: 'revive-target' } });
  assert.equal(activate.ok, true, activate.reason);
  await passToResolve(game, 22);
  assert.equal(game.pendingChoice?.type,'special_summon_position');
  assert.equal(applyAction(game,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:'attack'}).ok,true);
  assert.equal(p.field.monsters.filter(Boolean).length, 1);
  assert.equal(p.field.monsters.find(Boolean).name, 'Alvo do outro Cemitério');
  assert.equal(other.graveyard.length, 0);
});

test('efeito sem cadastro ou ativação sem alvo válido é recusado sem consumir a carta', () => {
  const game = fixture();
  const p = game.players[11];
  p.hand = [spell(99999999, 'Carta com efeito não implementado')];
  const unsupported = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(unsupported.ok, false);
  assert.match(unsupported.reason, /efeitos registrados/);
  assert.equal(p.hand.length, 1);
  p.hand = [spell(83764718, 'Monster Reborn')];
  const missingTarget = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(missingTarget.ok, false);
  assert.match(missingTarget.reason, /alvo válido/);
  assert.equal(p.hand.length, 1);
});

test('não abre janela nem aceita passar prioridade quando não há respostas válidas', () => {
  const game = fixture();
  game.players[11].hand = [spell(55144522, 'Pot of Greed')];
  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }).ok, true);
  assert.equal(game.chain, null, 'o efeito foi resolvido sem abrir janela vazia');
  assert.equal(applyAction(game, 11, { type: 'CHAIN_PASS' }).ok, false);
  assert.equal(applyAction(game, 22, { type: 'CHAIN_PASS' }).ok, false);
});

test('efeito ativado em um monstro exige alvo válido e paga tributo antes de resolver', async () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...card(74131780, 'Exiled Force'), instanceId: 'exiled', ownerId: 11, position: 'attack' };
  game.players[22].field.monsters[0] = { ...card(930, 'Alvo'), instanceId: 'target', ownerId: 22, position: 'attack' };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0,
    target: { ownerId: 22, zone: 'monster', slot: 0, instanceId: 'target' } });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].field.monsters[0], null, 'o monstro é tributado como custo');
  assert.ok(game.players[11].graveyard.some(c => c.instanceId === 'exiled'));
  await passToResolve(game, 22);
  assert.equal(game.players[22].field.monsters[0], null);
  assert.ok(game.players[22].graveyard.some(c => c.instanceId === 'target'));
});

test('Raigeki destrói os monstros do oponente após a corrente resolver e preserva os monstros do ativador', async () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [spell(12580477, 'Raigeki')];
  a.field.monsters[0] = { ...card(1001, 'Monstro de Alice'), instanceId: 'alice-field-monster', ownerId: 11, position: 'attack' };
  b.field.monsters[0] = { ...card(1002, 'Monstro de Bruno'), instanceId: 'bruno-field-monster', ownerId: 22, position: 'attack' };
  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }).ok, true);
  await passToResolve(game, 22);
  assert.ok(a.field.monsters[0], 'o monstro do ativador deve continuar no campo');
  assert.equal(b.field.monsters[0], null, 'o monstro do oponente deve ser destruído');
  assert.ok(b.graveyard.some(c => c.instanceId === 'bruno-field-monster'));
});

test('Tufão Espacial Místico destrói o alvo selecionado e envia ambas as cartas ao Cemitério sem duplicação', async () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [spell(5318639, 'Mystical Space Typhoon')];
  const target = { ...spell(99901, 'Armadilha colocada', 'Trap Card', 'set-target'), ownerId: 22, faceDown: true, setTurn: 1 };
  b.field.spells[2] = target;
  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 22, zone: 'spell', slot: 2, instanceId: 'set-target' } }).ok, true);
  await passToResolve(game, 22);
  assert.equal(b.field.spells[2], null);
  assert.equal(b.graveyard.filter(c => c.instanceId === 'set-target').length, 1);
  assert.equal(a.graveyard.filter(c => c.id === 5318639).length, 1);
});

test('Cilindro Mágico cancela o ataque e causa dano ao controlador atacante igual ao ATK do atacante', async () => {
  const game = fixture();
  game.phase = 'BATTLE';
  const attacker = { ...card(1101, 'Atacante 1800', 'Effect Monster', { atk: 1800 }), instanceId: 'magic-cylinder-attacker', ownerId: 11, position: 'attack', hasAttacked: false };
  game.players[11].field.monsters[0] = attacker;
  game.players[22].field.spells[0] = { ...spell(62279055, 'Magic Cylinder', 'Trap Card', 'set-cylinder'), ownerId: 22, faceDown: true, setTurn: 1 };
  assert.equal(applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null }).ok, true);
  assert.ok(game.chain);
  assert.equal(applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 }).ok, true);
  await passToResolve(game, 11);
  assert.equal(game.players[11].lifePoints, 6200);
  assert.equal(game.players[22].lifePoints, 8000);
  assert.ok(game.players[11].field.monsters[0], 'o atacante continua no campo se não foi destruído');
});


test('não abre janela de resposta a ataque quando o defensor não possui uma resposta válida', () => {
  const game = fixture();
  game.phase = 'BATTLE';
  game.players[11].field.monsters[0] = { ...card(1200, 'Atacante', 'Effect Monster', { atk: 1600 }), instanceId: 'no-window-attacker', ownerId: 11, position: 'attack', hasAttacked: false };
  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(result.ok, true);
  assert.equal(game.chain, null);
  assert.equal(game.players[22].lifePoints, 6400, 'o combate resolve sem mostrar janela vazia');
});

test('Julgamento Solene paga metade dos LP e nega uma ativação de Magia', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [spell(55144522, 'Pot of Greed')];
  a.deck = [card(1401, 'Carta de compra'), card(1402, 'Segunda carta de compra')];
  b.field.spells[0] = { ...spell(41420027, 'Solemn Judgment', 'Trap Card', 'set-solemn'), ownerId: 22, faceDown: true, setTurn: 1 };
  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }).ok, true);
  assert.ok(game.chain, 'a resposta válida abre a janela');
  const response = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(response.ok, true, response.reason);
  assert.equal(b.lifePoints, 4000, 'o custo é pago na ativação');
  assert.equal(game.chain, null, 'sem outras respostas, a corrente resolve automaticamente');
  assert.equal(a.hand.length, 0, 'Pote da Ganância foi negado e não comprou');
  assert.ok(a.graveyard.some(c => c.id === 55144522));
  assert.ok(b.graveyard.some(c => c.id === 41420027));
});


test('Julgamento Solene também nega uma Invocação e devolve a Invocação Normal', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [{ ...card(1901, 'Monstro a Invocar'), instanceId: 'solemn-summon-target', ownerId: 11 }];
  b.field.spells[0] = { ...spell(41420027, 'Solemn Judgment', 'Trap Card', 'solemn-summon'), ownerId: 22, faceDown: true, setTurn: 1 };
  const summon = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(summon.ok, true, summon.reason);
  assert.ok(game.chain, 'a Invocação abriu janela de resposta');
  const response = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(response.ok, true, response.reason);
  assert.equal(game.players[11].field.monsters.every(monster => !monster), true);
  assert.equal(a.normalSummoned, false);
  assert.equal(b.lifePoints, 4000);
  assert.ok(b.graveyard.some(item => item.id === 41420027));
});

test('Skill Drain não nega Exiled Force depois que ele foi tributado como custo', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.field.spells[0] = { ...spell(82732705, 'Skill Drain', 'Trap Card', 'active-skill-drain'), ownerId: 11, faceDown: false, activated: true };
  a.field.monsters[0] = { ...card(74131780, 'Exiled Force'), instanceId: 'exiled-cost', ownerId: 11, position: 'attack' };
  b.field.monsters[0] = { ...card(1902, 'Alvo'), instanceId: 'exiled-target', ownerId: 22, position: 'attack' };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0,
    target: { ownerId: 22, zone: 'monster', slot: 0, instanceId: 'exiled-target' } });
  assert.equal(result.ok, true, result.reason);
  assert.equal(a.field.monsters[0], null, 'Exiled Force foi tributado ao ativar');
  assert.equal(b.field.monsters[0], null, 'Skill Drain não nega um efeito cuja fonte já saiu do campo como custo');
  assert.ok(b.graveyard.some(item => item.instanceId === 'exiled-target'));
});

test('Sangan descartado da mão não ativa o gatilho de busca de campo para Cemitério', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [spell(72892473, 'Card Destruction'), card(26202165, 'Sangan', 'Effect Monster', { atk: 1000, def: 600 })];
  a.deck = [card(1903, 'Alvo de Sangan', 'Effect Monster', { atk: 1500, def: 1000 }), card(1904, 'Compra do efeito')];
  b.hand = [card(1905, 'Carta de Bruno')];
  b.deck = [card(1906, 'Compra de Bruno')];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.ok(a.graveyard.some(item => Number(item.id) === 26202165));
  assert.ok(a.deck.some(item => Number(item.id) === 1903), 'a carta elegível continua no Deck');
  assert.ok(!a.hand.some(item => Number(item.id) === 1903), 'Sangan não buscou após ser descartado da mão');
});

test('Skill Drain nega o efeito de um monstro com a face para cima que permanece no campo ao resolver', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.field.spells[0] = { ...spell(82732705, 'Skill Drain', 'Trap Card', 'active-skill-drain-branch'), ownerId: 11, faceDown: false, activated: true, continuous: true };
  const source = { ...card(74131780, 'Fonte de efeito de monstro'), instanceId: 'skill-drain-stays-faceup', ownerId: 11, position: 'attack' };
  const target = { ...card(1907, 'Alvo para o efeito'), instanceId: 'skill-drain-protected-target', ownerId: 22, position: 'attack' };
  a.field.monsters[0] = source;
  b.field.monsters[0] = target;
  // Fixture de resolução: exercita a regra central para uma fonte que ainda está face-up.
  // Exiled Force normalmente paga o próprio corpo como custo; por isso esta corrente é
  // deliberadamente sintética e não afirma que Exiled Force seria negado em jogo real.
  game.chain = { id: 'skill-drain-branch-test', context: { kind: 'effect', sourcePlayerId: 11, chainLinks: 1 },
    links: [{ id: 'skill-drain-link', playerId: 11, card: { ...source }, effectKey: 'exiled_force', speed: 1,
      target: { ownerId: 22, zone: 'monster', slot: 0, instanceId: target.instanceId }, sourceZone: 'monster', sourceSlot: 0,
      sourceCard: { ...source }, sourceAlreadyMoved: false, createdTurn: game.turn }],
    priorityPlayerId: 22, consecutivePasses: 0 };
  const result = applyAction(game, 22, { type: 'CHAIN_PASS' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(a.field.monsters[0].instanceId, source.instanceId, 'a fonte fica no campo');
  assert.equal(b.field.monsters[0].instanceId, target.instanceId, 'o efeito não destrói o alvo');
  assert.ok(game.log.some(entry => entry.message.includes('Skill Drain negou o efeito')));
});

test('Skill Drain permanece no campo após resolver e paga o custo de 1000 LP', () => {
  const game = fixture();
  const p = game.players[11];
  p.field.spells[0] = { ...spell(82732705, 'Skill Drain', 'Trap Card', 'set-skill-drain'), ownerId: 11, faceDown: true, setTurn: 1 };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(p.lifePoints, 7000);
  assert.equal(p.field.spells[0].faceDown, false);
  assert.equal(p.field.spells[0].activated, true);
  assert.equal(p.graveyard.some(c => c.id === 82732705), false, 'a Armadilha contínua não vai ao Cemitério ao resolver');
});

test('Vassoura de Penas da Harpia destrói todas as Magias/Armadilhas do oponente', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [spell(18144506, "Harpie's Feather Duster")];
  b.field.spells[0] = { ...spell(44095762, 'Mirror Force', 'Trap Card', 'backrow-a'), ownerId: 22, faceDown: true, setTurn: 1 };
  b.field.spells[2] = { ...spell(4206964, 'Trap Hole', 'Trap Card', 'backrow-b'), ownerId: 22, faceDown: true, setTurn: 1 };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(b.field.spells.filter(Boolean).length, 0);
  assert.ok(b.graveyard.some(c => c.instanceId === 'backrow-a'));
  assert.ok(b.graveyard.some(c => c.instanceId === 'backrow-b'));
});

test('Destruição de Cartas descarta as mãos e cada jogador compra a mesma quantidade', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [spell(72892473, 'Destruição de Cartas'), card(701, 'A1'), card(702, 'A2')];
  b.hand = [card(703, 'B1')];
  a.deck = [card(704, 'A compra 1'), card(705, 'A compra 2')];
  b.deck = [card(706, 'B compra 1')];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.deepEqual(a.hand.map(item => Number(item.id)).sort((x, y) => x - y), [704, 705]);
  assert.deepEqual(b.hand.map(item => Number(item.id)), [706]);
  assert.equal(a.graveyard.filter(item => [701, 702].includes(Number(item.id))).length, 2);
  assert.equal(b.graveyard.some(item => Number(item.id) === 703), true);
});

test('Destruição de Cartas encerra o duelo quando um jogador não consegue comprar a quantidade exigida', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [spell(72892473, 'Destruição de Cartas'), card(1908, 'Carta descartada')];
  a.deck = [];
  b.hand = [];
  b.deck = [card(1909, 'Carta do adversário')];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.status, 'finished');
  assert.equal(game.winnerId, 22);
  assert.match(game.finishReason, /não havia cartas suficientes no Deck/);
  assert.ok(a.graveyard.some(item => Number(item.id) === 1908));
});

test('Julgamento Solene pode responder à Invocação-Fusão e a Fusão negada não pode ser revivida', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.extraDeck = [{ ...card(1910, 'Blue-Eyes Ultimate Dragon', 'Fusion Monster', { atk: 4500, def: 3800, level: 12,
    description: '3 \"Blue-Eyes White Dragon\"\nMust be Fusion Summoned.' }), instanceId: 'solemn-fusion', ownerId: 11 }];
  a.hand = [spell(24094653, 'Polymerization'),
    card(1911, 'Blue-Eyes White Dragon', 'Normal Monster', { atk: 3000, def: 2500, level: 8 }),
    card(1912, 'Blue-Eyes White Dragon', 'Normal Monster', { atk: 3000, def: 2500, level: 8 }),
    card(1913, 'Blue-Eyes White Dragon', 'Normal Monster', { atk: 3000, def: 2500, level: 8 })];
  b.field.spells[0] = { ...spell(41420027, 'Solemn Judgment', 'Trap Card', 'set-solemn-fusion'), ownerId: 22, faceDown: true, setTurn: 1 };
  const fusion = applyAction(game, 11, { type: 'FUSION_SUMMON', extraIndex: 0, fusionSpellHandIndex: 0,
    materials: [{ source: 'hand', index: 1 }, { source: 'hand', index: 2 }, { source: 'hand', index: 3 }], position: 'attack' });
  assert.equal(fusion.ok, true, fusion.reason);
  assert.equal(fusion.chainOpened, true, 'a Invocação-Fusão abre janela para respostas válidas');
  assert.ok(game.chain);
  const response = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(response.ok, true, response.reason);
  assert.equal(game.chain, null, 'a corrente foi resolvida');
  assert.equal(a.field.monsters.every(monster => !monster), true, 'a Invocação-Fusão foi negada');
  const fusedInGrave = a.graveyard.find(item => Number(item.id) === 1910);
  assert.ok(fusedInGrave);
  assert.notEqual(fusedInGrave.properlySummoned, true);
  a.hand = [spell(83764718, 'Monster Reborn')];
  const reborn = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 11, zone: 'graveyard', index: a.graveyard.findIndex(item => Number(item.id) === 1910), instanceId: fusedInGrave.instanceId } });
  assert.equal(reborn.ok, false, 'Fusão cuja Invocação foi negada não é elegível para reviver');
  assert.equal(a.hand.length, 1);
});

test('Tributo Torrencial pode responder a uma Invocação Especial normalizada pelo motor', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [{ ...card(1914, 'Cyber Dragon', 'Effect Monster', { atk: 2100, def: 1600,
    description: 'If your opponent controls a monster and you control no monsters, you can Special Summon this card from your hand.' }), instanceId: 'cyber-dragon-special', ownerId: 11 }];
  b.field.monsters[0] = { ...card(1915, 'Monstro rival'), instanceId: 'rival-existing-monster', ownerId: 22, position: 'attack' };
  b.field.spells[0] = { ...spell(53582587, 'Torrential Tribute', 'Trap Card', 'set-torrential-special'), ownerId: 22, faceDown: true, setTurn: 1 };
  const summoned = applyAction(game, 11, { type: 'SPECIAL_SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(summoned.ok, true, summoned.reason);
  assert.equal(summoned.chainOpened, true, 'a Invocação Especial abre janela para Tributo Torrencial');
  const response = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(response.ok, true, response.reason);
  assert.equal(game.chain, null);
  assert.equal(a.field.monsters.every(monster => !monster), true);
  assert.equal(b.field.monsters.every(monster => !monster), true);
  assert.ok(a.graveyard.some(item => Number(item.id) === 1914));
});

test('Tributo Torrencial responde à Invocação e destrói todos os monstros no campo', async () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [{ ...card(911, 'Monstro convocado', 'Effect Monster', { atk: 1200 }), instanceId: 'summon-torrential', ownerId: 11 }];
  b.field.monsters[1] = { ...card(912, 'Monstro defensor'), instanceId: 'defender-torrential', ownerId: 22, position: 'attack' };
  b.field.spells[0] = { ...spell(53582587, 'Torrential Tribute', 'Trap Card', 'torrential-trap'), ownerId: 22, faceDown: true, setTurn: 1 };
  const summon = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(summon.ok, true, summon.reason);
  assert.ok(game.chain);
  const activation = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(activation.ok, true, activation.reason);
  await passToResolve(game, 11);
  assert.equal(a.field.monsters.every(monster => !monster), true);
  assert.equal(b.field.monsters.every(monster => !monster), true);
});

test('Reforço do Exército abre seleção de todos os Guerreiros de Nível 4 ou menos e adiciona o escolhido', () => {
  const game = fixture();
  const p = game.players[11];
  p.hand = [spell(32807846, 'Reinforcement of the Army')];
  p.deck = [
    card(915, 'Guerreiro A', 'Effect Monster', { race: 'Warrior', level: 4, atk: 1600 }),
    card(916, 'Guerreiro B', 'Effect Monster', { race: 'Warrior', level: 3, atk: 1000 }),
    card(917, 'Mago não elegível', 'Effect Monster', { race: 'Spellcaster', level: 4 })
  ];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.pendingChoice?.type, 'deck_search');
  const choice = viewFor(game, 11).pendingChoice;
  assert.deepEqual(choice.candidates.map(candidate => Number(candidate.card.id)), [915, 916]);
  const wanted = choice.candidates.find(candidate => Number(candidate.card.id) === 916);
  assert.ok(wanted);
  assert.equal(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: wanted.choiceId }).ok, true);
  assert.ok(p.hand.some(item => Number(item.id) === 916));
  assert.ok(p.deck.some(item => Number(item.id) === 915), 'o Guerreiro não escolhido continua no Deck');
  assert.ok(p.deck.some(item => Number(item.id) === 917), 'cartas que não atendem ao filtro não são oferecidas');
});

test('Sangan abre a seleção de monstros com 1500 ATK ou menos quando é destruído no campo', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [spell(12580477, 'Raigeki')];
  b.field.monsters[0] = { ...card(26202165, 'Sangan', 'Effect Monster', { atk: 1000, def: 600 }), instanceId: 'sangan-trigger', ownerId: 22 };
  b.deck = [card(920, 'Alvo de Sangan', 'Effect Monster', { atk: 1500, def: 1000 }), card(921, 'Monstro forte', 'Effect Monster', { atk: 2000, def: 1000 })];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(b.field.monsters[0], null);
  assert.equal(b.hand.some(item => Number(item.id) === 920), false, 'a escolha deve ser do jogador');
  const choice = viewFor(game, 22).pendingChoice;
  assert.equal(choice.type, 'deck_search');
  assert.deepEqual(choice.candidates.map(candidate => Number(candidate.card.id)), [920]);
  assert.equal(applyAction(game, 22, { type: 'RESOLVE_PENDING_CHOICE', choiceId: choice.candidates[0].choiceId }).ok, true);
  assert.equal(b.hand.some(item => Number(item.id) === 920), true);
  assert.equal(b.deck.some(item => Number(item.id) === 920), false);
});

test('Bruxa da Floresta Negra abre a seleção de monstros com 1500 DEF ou menos quando vai ao Cemitério', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [spell(12580477, 'Raigeki')];
  b.field.monsters[0] = { ...card(78010363, 'Witch of the Black Forest', 'Effect Monster', { atk: 1100, def: 1200 }), instanceId: 'witch-trigger', ownerId: 22 };
  b.deck = [card(922, 'Alvo de Witch', 'Effect Monster', { atk: 1700, def: 1500 }), card(923, 'Monstro de DEF alta', 'Effect Monster', { atk: 1600, def: 1800 })];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(b.field.monsters[0], null);
  assert.equal(b.hand.some(item => Number(item.id) === 922), false, 'a Bruxa não escolhe automaticamente');
  const choice = viewFor(game, 22).pendingChoice;
  assert.equal(choice.type, 'deck_search');
  assert.deepEqual(choice.candidates.map(candidate => Number(candidate.card.id)), [922]);
  assert.equal(applyAction(game, 22, { type: 'RESOLVE_PENDING_CHOICE', choiceId: choice.candidates[0].choiceId }).ok, true);
  assert.equal(b.hand.some(item => Number(item.id) === 922), true);
  assert.equal(b.deck.some(item => Number(item.id) === 922), false);
  assert.equal(b.deck.some(item => Number(item.id) === 923), true);
});

// Efeitos adicionais promovidos à whitelist após testes comportamentais de resultado.
test('Buraco Negro destrói todos os monstros no campo e preserva as outras cartas', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [spell(53129443, 'Dark Hole')];
  a.field.monsters[0] = { ...card(2301, 'Monstro Aliado'), instanceId: 'dark-hole-own', ownerId: 11 };
  b.field.monsters[2] = { ...card(2302, 'Monstro Rival'), instanceId: 'dark-hole-opponent', ownerId: 22 };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(a.field.monsters.filter(Boolean).length, 0);
  assert.equal(b.field.monsters.filter(Boolean).length, 0);
  assert.ok(a.graveyard.some(item => item.instanceId === 'dark-hole-own'));
  assert.ok(b.graveyard.some(item => item.instanceId === 'dark-hole-opponent'));
});

test('Armadura Sakuretsu destrói o atacante e cancela o combate', async () => {
  const game = fixture();
  game.phase = 'BATTLE';
  const attacker = { ...card(2310, 'Atacante Rival', 'Effect Monster', { atk: 1800 }), instanceId: 'sakuretsu-attacker', ownerId: 11, position: 'attack', hasAttacked: false };
  game.players[11].field.monsters[0] = attacker;
  game.players[22].field.spells[0] = { ...spell(56120475, 'Sakuretsu Armor', 'Trap Card', 'sakuretsu-set'), ownerId: 22, faceDown: true, setTurn: 1 };
  const attack = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(attack.ok, true, attack.reason);
  const activated = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(activated.ok, true, activated.reason);
  await passToResolve(game, 11);
  assert.equal(game.players[11].field.monsters[0], null);
  assert.ok(game.players[11].graveyard.some(item => item.instanceId === 'sakuretsu-attacker'));
  assert.ok(game.players[22].graveyard.some(item => item.id === 56120475));
  assert.equal(game.players[11].lifePoints, 8000);
});

test('Negar Ataque cancela o ataque e encerra a Fase de Batalha', async () => {
  const game = fixture();
  game.phase = 'BATTLE';
  game.players[11].field.monsters[0] = { ...card(2320, 'Atacante', 'Effect Monster', { atk: 1500 }), instanceId: 'negate-attacker', ownerId: 11, position: 'attack', hasAttacked: false };
  game.players[22].field.spells[0] = { ...spell(14315573, 'Negate Attack', 'Trap Card', 'negate-attack-set'), ownerId: 22, faceDown: true, setTurn: 1 };
  assert.equal(applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null }).ok, true);
  const activated = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(activated.ok, true, activated.reason);
  await passToResolve(game, 11);
  assert.equal(game.phase, 'MAIN2');
  assert.equal(game.players[11].field.monsters[0].instanceId, 'negate-attacker');
  assert.equal(game.players[11].lifePoints, 8000);
});

test('Tempestade Pesada destrói Magias e Armadilhas de ambos os lados e da Zona de Campo', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [spell(19613556, 'Heavy Storm')];
  a.field.spells[0] = { ...spell(2391, 'Magia própria'), ownerId: 11, faceDown: true };
  b.field.spells[2] = { ...spell(2392, 'Armadilha rival', 'Trap Card'), ownerId: 22, faceDown: true };
  b.field.fieldSpell = { ...spell(2393, 'Campo rival'), ownerId: 22, isFieldSpell: true };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(a.field.spells.filter(Boolean).length, 0);
  assert.equal(b.field.spells.filter(Boolean).length, 0);
  assert.equal(b.field.fieldSpell, null);
  assert.ok(a.graveyard.some(item => item.id === 2391));
  assert.ok(b.graveyard.some(item => item.id === 2392));
  assert.ok(b.graveyard.some(item => item.id === 2393));
});

test('Fissura escolhe o monstro adversário com menor ATK entre os face-up', () => {
  const game = fixture();
  const p = game.players[11], o = game.players[22];
  p.hand = [spell(66788016, 'Fissure')];
  o.field.monsters[0] = { ...card(2401, 'ATK 1500', 'Effect Monster', { atk: 1500 }), instanceId: 'fissure-1500', ownerId: 22, faceDown: false };
  o.field.monsters[1] = { ...card(2402, 'ATK 900', 'Effect Monster', { atk: 900 }), instanceId: 'fissure-900', ownerId: 22, faceDown: false };
  o.field.monsters[2] = { ...card(2403, 'Virado para baixo', 'Effect Monster', { atk: 100 }), instanceId: 'fissure-hidden', ownerId: 22, faceDown: true };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(o.field.monsters[1], null);
  assert.equal(o.field.monsters[0].instanceId, 'fissure-1500');
  assert.equal(o.field.monsters[2].instanceId, 'fissure-hidden');
});

test('Terremoto Devastador escolhe o monstro adversário com maior DEF entre os face-up', () => {
  const game = fixture();
  const p = game.players[11], o = game.players[22];
  p.hand = [spell(97169186, 'Smashing Ground')];
  o.field.monsters[0] = { ...card(2411, 'DEF 1000', 'Effect Monster', { def: 1000 }), instanceId: 'smash-1000', ownerId: 22, faceDown: false };
  o.field.monsters[1] = { ...card(2412, 'DEF 2000', 'Effect Monster', { def: 2000 }), instanceId: 'smash-2000', ownerId: 22, faceDown: false };
  o.field.monsters[2] = { ...card(2413, 'Virado para baixo', 'Effect Monster', { def: 5000 }), instanceId: 'smash-hidden', ownerId: 22, faceDown: true };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(o.field.monsters[1], null);
  assert.equal(o.field.monsters[0].instanceId, 'smash-1000');
  assert.equal(o.field.monsters[2].instanceId, 'smash-hidden');
});

test('Duende Ganancioso compra uma carta e concede 1000 LP ao oponente', () => {
  const game = fixture();
  const p = game.players[11], o = game.players[22];
  p.hand = [spell(70368879, 'Upstart Goblin')];
  p.deck = [card(2421, 'Compra Duende')];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.ok(p.hand.some(item => item.id === 2421));
  assert.equal(o.lifePoints, 9000);
  assert.equal(p.deck.length, 0);
});

test('Livro da Lua coloca um monstro face-up em Defesa virado para baixo', () => {
  const game = fixture();
  const p = game.players[11], o = game.players[22];
  p.hand = [spell(14087893, 'Book of Moon')];
  o.field.monsters[0] = { ...card(2431, 'Alvo do Livro'), instanceId: 'book-target', ownerId: 22, position: 'attack', faceDown: false };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 22, zone: 'monster', slot: 0, instanceId: 'book-target' } });
  assert.equal(result.ok, true, result.reason);
  assert.equal(o.field.monsters[0].faceDown, true);
  assert.equal(o.field.monsters[0].position, 'defense');
});

test('Grande Trunada devolve Magias e Armadilhas às mãos em vez de destruí-las', () => {
  const game = fixture();
  const p = game.players[11], o = game.players[22];
  p.hand = [spell(42703248, 'Giant Trunade')];
  p.field.spells[0] = { ...spell(2441, 'Magia A'), ownerId: 11, faceDown: true };
  o.field.spells[1] = { ...spell(2442, 'Armadilha B', 'Trap Card'), ownerId: 22, faceDown: true };
  o.field.fieldSpell = { ...spell(2443, 'Campo C'), ownerId: 22, isFieldSpell: true };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.ok(p.hand.some(item => item.id === 2441));
  assert.ok(o.hand.some(item => item.id === 2442));
  assert.ok(o.hand.some(item => item.id === 2443));
  assert.equal(p.field.spells.filter(Boolean).length, 0);
  assert.equal(o.field.spells.filter(Boolean).length, 0);
  assert.equal(o.field.fieldSpell, null);
});

test('Grande Trunada devolve Chamado dos Assombrados à mão e destrói o monstro vinculado', () => {
  const game = fixture();
  const p = game.players[11];
  p.field.spells[0] = { ...spell(97077563, 'Call of the Haunted', 'Trap Card', 'trunade-call'), ownerId: 11,
    instanceId: 'trunade-call', faceDown: false, activated: true, linkedMonsterInstanceId: 'trunade-revived' };
  p.field.monsters[0] = { ...card(2701, 'Monstro revivido', 'Effect Monster'), ownerId: 11, instanceId: 'trunade-revived',
    faceDown: false, revivedByTrapInstanceId: 'trunade-call' };
  p.hand = [{ ...spell(42703248, 'Giant Trunade', 'Spell Card', 'trunade-main'), ownerId: 11, instanceId: 'trunade-main' }];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(p.field.spells[0], null);
  assert.ok(p.hand.some(item => item.instanceId === 'trunade-call'), 'Call of the Haunted deve voltar à mão');
  assert.equal(p.field.monsters[0], null, 'o monstro vinculado deve ser destruído quando a Armadilha deixa o campo');
  assert.ok(p.graveyard.some(item => item.instanceId === 'trunade-revived'));
});

test('Fábrica Sombria abre a seleção e recupera os dois Monstros Normais escolhidos', () => {
  const game = fixture();
  const p = game.players[11];
  p.hand = [spell(90928333, 'Dark Factory of Mass Production')];
  p.graveyard = [
    { ...card(2451, 'Normal A', 'Normal Monster'), instanceId: 'factory-a', ownerId: 11 },
    { ...card(2452, 'Efeito X', 'Effect Monster'), instanceId: 'factory-effect', ownerId: 11 },
    { ...card(2453, 'Normal B', 'Normal Monster'), instanceId: 'factory-b', ownerId: 11 }
  ];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  let choice = viewFor(game, 11).pendingChoice;
  assert.equal(choice.type, 'effect_multi_choice');
  const ids = ['Normal A', 'Normal B'].map(name => choice.candidates.find(item => item.card.name === name).choiceId);
  assert.equal(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: ids }).ok, true);
  assert.ok(p.hand.some(item => item.instanceId === 'factory-a'));
  assert.ok(p.hand.some(item => item.instanceId === 'factory-b'));
  assert.equal(p.graveyard.some(item => item.instanceId === 'factory-effect'), true);
});

test('Tornado de Poeira destrói a Magia/Armadilha alvo', () => {
  const game = fixture();
  const p = game.players[11], o = game.players[22];
  p.field.spells[0] = { ...spell(60082869, 'Dust Tornado', 'Trap Card', 'dust-tornado-set'), ownerId: 11, faceDown: true, setTurn: 1 };
  o.field.spells[1] = { ...spell(2461, 'Alvo no campo'), ownerId: 22, faceDown: true, instanceId: 'dust-target' };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0,
    target: { ownerId: 22, zone: 'spell', slot: 1, instanceId: 'dust-target' } });
  assert.equal(result.ok, true, result.reason);
  assert.equal(o.field.spells[1], null);
  assert.ok(o.graveyard.some(item => item.instanceId === 'dust-target'));
  assert.ok(p.graveyard.some(item => item.id === 60082869));
});

test('Tornado de Poeira pode opcionalmente Baixar uma Magia/Armadilha da mão depois de destruir uma carta rival', () => {
  const game = fixture();
  const p = game.players[11], o = game.players[22];
  p.field.spells[0] = { ...spell(60082869, 'Dust Tornado', 'Trap Card', 'dust-tornado-set-optional'), ownerId: 11, faceDown: true, setTurn: 1 };
  p.hand = [{ ...spell(98427577, 'Reinforcements', 'Trap Card', 'reinforcements-hand'), ownerId: 11, instanceId: 'reinforcements-hand' }];
  o.field.spells[1] = { ...spell(2462, 'Magia rival', 'Spell Card', 'dust-target-optional'), ownerId: 22, faceDown: true, instanceId: 'dust-target-optional' };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0,
    target: { ownerId: 22, zone: 'spell', slot: 1, instanceId: 'dust-target-optional' } });
  assert.equal(result.ok, true, result.reason);
  assert.equal(o.field.spells[1], null);
  assert.equal(game.pendingChoice?.filterKey, 'dust_tornado_set', 'abre a escolha opcional depois da destruição');
  const choice = game.pendingChoice.candidates.find(candidate => candidate.card.name === 'Reinforcements');
  assert.ok(choice);
  const set = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: [choice.choiceId] });
  assert.equal(set.ok, true, set.reason);
  assert.equal(p.field.spells[0]?.name, 'Reinforcements');
  assert.equal(p.field.spells[0]?.faceDown, true);
  assert.equal(p.field.spells[0]?.setTurn, game.turn);
  assert.equal(p.hand.length, 0);
});

test('Tornado de Poeira não pode escolher uma Magia/Armadilha do próprio controlador', () => {
  const game = fixture();
  const p = game.players[11];
  p.field.spells[0] = { ...spell(60082869, 'Dust Tornado', 'Trap Card', 'dust-tornado-own'), ownerId: 11, faceDown: true, setTurn: 1 };
  p.field.spells[1] = { ...spell(2463, 'Magia própria', 'Spell Card', 'dust-own-target'), ownerId: 11, faceDown: true, instanceId: 'dust-own-target' };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0,
    target: { ownerId: 11, zone: 'spell', slot: 1, instanceId: 'dust-own-target' } });
  assert.equal(result.ok, false);
  assert.match(result.reason, /controlada pelo oponente/i);
  assert.ok(p.field.spells[1]);
});

test('Anel da Destruição só responde no turno rival e destrói monstro elegível, causando dano aos dois', () => {
  const game = fixture();
  const p = game.players[11], o = game.players[22];
  game.activePlayerId = 22;
  game.phase = 'BATTLE';
  p.field.spells[0] = { ...spell(83555666, 'Ring of Destruction', 'Trap Card', 'ring-of-destruction-set'),
    ownerId: 11, faceDown: true, setTurn: 1 };
  o.field.monsters[0] = { ...card(2471, 'Alvo de 1700 ATK', 'Effect Monster', { atk: 1700 }), instanceId: 'ring-target', ownerId: 22, faceDown: false };
  game.chain = { id: 'ring-test-chain', context: { kind: 'effect', sourcePlayerId: 22, chainLinks: 1 },
    links: [{ id: 'top-effect', playerId: 22, card: spell(55144522, 'Pot of Greed'), sourceCard: spell(55144522, 'Pot of Greed'), sourceZone: 'hand', effectKey: 'pot_of_greed', speed: 1 }],
    priorityPlayerId: 11, consecutivePasses: 0 };
  const result = applyAction(game, 11, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0,
    target: { ownerId: 22, zone: 'monster', slot: 0, instanceId: 'ring-target' } });
  assert.equal(result.ok, true, result.reason);
  assert.equal(o.field.monsters[0], null);
  assert.equal(p.lifePoints, 6300);
  assert.equal(o.lifePoints, 6300);
});

test('Caridade Graciosa compra três cartas e descarta as duas escolhidas pelo jogador', () => {
  const game = fixture();
  const p = game.players[11];
  p.hand = [spell(79571449, 'Graceful Charity'), card(2481, 'Descartar A'), card(2482, 'Descartar B')];
  p.deck = [card(2483, 'Compra A'), card(2484, 'Compra B'), card(2485, 'Compra C')];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  let choice = viewFor(game, 11).pendingChoice;
  assert.equal(choice.type, 'effect_multi_choice');
  const ids = ['Descartar A', 'Descartar B'].map(name => choice.candidates.find(item => item.card.name === name).choiceId);
  assert.equal(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: ids }).ok, true);
  assert.equal(p.hand.length, 3);
  assert.equal(p.deck.length, 0);
  assert.ok(p.graveyard.some(item => item.id === 2481));
  assert.ok(p.graveyard.some(item => item.id === 2482));
  assert.ok(p.graveyard.some(item => item.id === 79571449));
});

test('Tributo aos Condenados paga o descarte e destrói o monstro-alvo', () => {
  const game = fixture();
  const p = game.players[11], o = game.players[22];
  p.hand = [card(2491, 'Carta descartada', 'Effect Monster', { instanceId: 'tribute-cost-card' }), spell(79759861, 'Tribute to the Doomed')];
  o.field.monsters[0] = { ...card(2492, 'Monstro alvo'), instanceId: 'tribute-doomed-target', ownerId: 22 };
  let result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 1,
    target: { ownerId: 22, zone: 'monster', slot: 0, instanceId: 'tribute-doomed-target' } });
  assert.equal(result.ok, true, result.reason);
  const pending = viewFor(game, 11).pendingChoice;
  assert.equal(pending.type, 'effect_cost_choice');
  const cost = pending.candidates.find(candidate => candidate.card.name === 'Carta descartada');
  result = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: cost.choiceId });
  assert.equal(result.ok, true, result.reason);
  assert.equal(o.field.monsters[0], null);
  assert.ok(p.graveyard.some(item => item.instanceId === 'tribute-cost-card'));
  assert.ok(p.graveyard.some(item => item.id === 79759861));
});
