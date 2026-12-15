'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasImplementedEffect, hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const { CURATED_CARD_IDS } = require('../src/game/card-pool');
const { TOURNAMENT_PACK_CARD_NAMES } = require('../src/game/tournament-pack');

function card(id, name, type, options = {}) {
  return {
    id, name, type, card_type: type, atk: options.atk ?? 1000, def: options.def ?? 1000,
    level: options.level ?? 4, race: options.race || 'Warrior', attribute: options.attribute || 'EARTH',
    description: options.description || '', imageUrl: options.imageUrl || null,
    ownerId: options.ownerId ?? null, instanceId: options.instanceId || `tp1-last-${id}`,
    faceDown: Boolean(options.faceDown), position: options.position || 'attack', ...options
  };
}
function fixture() {
  const deck1 = Array.from({ length: 40 }, (_, index) => card(990000 + index, `Deck A ${index}`, 'Normal Monster', { ownerId: 11, instanceId: `deck-a-${index}` }));
  const deck2 = Array.from({ length: 40 }, (_, index) => card(991000 + index, `Deck B ${index}`, 'Normal Monster', { ownerId: 22, instanceId: `deck-b-${index}` }));
  const game = createGame({ duelId: 31466, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1, deck2 });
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

const TP1_EFFECT_CARDS = [
  [43487744, 'White Hole', 'Trap Card', 'white_hole'],
  [33413638, 'Cockroach Knight', 'Effect Monster', 'cockroach_knight'],
  [20871001, 'Blue Medicine', 'Spell Card', 'blue_medicine'],
  [56260110, 'Raimei', 'Spell Card', 'raimei'],
  [39897277, "Elf's Light", 'Spell Card', 'elfs_light'],
  [2370081, 'Steel Shell', 'Spell Card', 'steel_shell'],
  [18937875, 'Burning Spear', 'Spell Card', 'burning_spear'],
  [55321970, 'Gust Fan', 'Spell Card', 'gust_fan'],
  [53493204, 'Goddess with the Third Eye', 'Effect Monster', 'goddess_with_the_third_eye'],
  [99426834, 'Beastking of the Swamps', 'Effect Monster', 'beastking_of_the_swamps'],
  [50259460, 'Versago the Destroyer', 'Effect Monster', 'versago_the_destroyer'],
  [76775123, 'Patrol Robo', 'Effect Monster', 'patrol_robo'],
  [42883273, 'Wodan the Resident of the Forest', 'Effect Monster', 'wodan_the_resident_of_the_forest']
];

test('TP1: as 13 cartas com efeitos estão registradas, implementadas, validadas e aprovadas no catálogo', () => {
  assert.equal(TP1_EFFECT_CARDS.length, 13);
  for (const [id, name, type, key] of TP1_EFFECT_CARDS) {
    const candidate = { id, name, type, card_type: type, first_tcg_date: '2002-09-01' };
    assert.equal(TOURNAMENT_PACK_CARD_NAMES.includes(name), true, `${name}: pertence ao TP1 oficial`);
    assert.equal(getEffectDefinition(candidate)?.key, key, `${name}: definição de efeito`);
    assert.equal(hasImplementedEffect(candidate), true, `${name}: efeito implementado`);
    assert.equal(hasValidatedEffect(candidate), true, `${name}: efeito validado por testes`);
    assert.equal(isApprovedGameCard(candidate), true, `${name}: carta liberada no catálogo`);
    assert.ok(CURATED_CARD_IDS.includes(id), `${name}: ID na whitelist`);
  }
});

test('TP1: White Hole protege os monstros do controlador de Dark Hole sem negar a resolução', () => {
  const game = fixture();
  const a = game.players[11], b = game.players[22];
  a.hand = [card(53129443, 'Dark Hole', 'Spell Card', { ownerId: 11, instanceId: 'tp1-dark-hole' })];
  a.field.monsters[0] = card(300101, 'Monster A', 'Normal Monster', { ownerId: 11, instanceId: 'dark-hole-a' });
  b.field.monsters[0] = card(300102, 'Monster B', 'Normal Monster', { ownerId: 22, instanceId: 'dark-hole-b' });
  b.field.spells[0] = card(43487744, 'White Hole', 'Trap Card', { ownerId: 22, instanceId: 'white-hole-set', faceDown: true, setTurn: 1 });

  const darkHole = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(darkHole.ok, true, darkHole.reason);
  assert.ok(game.chain, 'Dark Hole abre resposta para White Hole');
  assert.equal(game.chain.links.at(-1).effectKey, 'dark_hole');
  assert.equal(game.chain.priorityPlayerId, 22);

  const response = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(response.ok, true, response.reason);
  assert.equal(game.chain, null, 'a corrente resolve quando não há respostas adicionais');
  assert.equal(a.field.monsters[0], null, 'Dark Hole continua destruindo os monstros do seu ativador');
  assert.equal(b.field.monsters[0]?.instanceId, 'dark-hole-b', 'White Hole protege os monstros do seu controlador');
  assert.ok(a.graveyard.some(item => item.id === 53129443), 'Dark Hole resolve e vai ao Cemitério');
  assert.ok(b.graveyard.some(item => item.id === 43487744), 'White Hole também vai ao Cemitério após resolver');
  assert.equal(game.log.some(entry => /Dark Hole.*foi negada/i.test(entry.message || '')), false, 'White Hole não nega a ativação de Dark Hole');
});

test('TP1: White Hole não pode responder a outra carta nem a uma ativação de Dark Hole do próprio controlador', () => {
  const game = fixture();
  const b = game.players[22];
  b.field.spells[0] = card(43487744, 'White Hole', 'Trap Card', { ownerId: 22, instanceId: 'white-hole-invalid', faceDown: true, setTurn: 1 });
  game.chain = {
    id: 'invalid-white-hole-chain', context: { kind: 'effect', chainLinks: 1, sourcePlayerId: 11 },
    links: [{ id: 'top-raigeki', playerId: 11, effectKey: 'raigeki', speed: 1, card: card(12580477, 'Raigeki', 'Spell Card', { ownerId: 11 }) }],
    priorityPlayerId: 22, consecutivePasses: 0
  };
  const wrongCard = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(wrongCard.ok, false, 'White Hole só responde ao Dark Hole');

  game.chain.links[0] = { id: 'top-own-dark-hole', playerId: 22, effectKey: 'dark_hole', speed: 1, card: card(53129443, 'Dark Hole', 'Spell Card', { ownerId: 22 }) };
  const ownActivation = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(ownActivation.ok, false, 'não pode ser usado contra Dark Hole do próprio controlador');
});

test('TP1: Cockroach Knight retorna ao topo do Deck após destruição ou descarte, ao fim da corrente', () => {
  const destroyedGame = fixture();
  const owner = destroyedGame.players[11];
  owner.hand = [card(53129443, 'Dark Hole', 'Spell Card', { ownerId: 11, instanceId: 'dark-hole-for-cockroach' })];
  owner.field.monsters[0] = card(33413638, 'Cockroach Knight', 'Effect Monster', { ownerId: 11, instanceId: 'cockroach-destroyed', atk: 800, def: 900, race: 'Insect' });
  const opponent = destroyedGame.players[22];
  opponent.field.monsters[0] = card(300203, 'Other Monster', 'Normal Monster', { ownerId: 22, instanceId: 'other-monster-destroyed' });

  const activated = applyAction(destroyedGame, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(destroyedGame.chain, null);
  assert.equal(owner.deck.at(-1)?.instanceId, 'cockroach-destroyed', 'retorna ao topo após Dark Hole resolver');
  assert.equal(owner.graveyard.some(item => item.instanceId === 'cockroach-destroyed'), false);
  assert.equal(opponent.field.monsters[0], null, 'Dark Hole ainda destrói o campo adversário');

  const discardGame = fixture();
  const discarder = discardGame.players[11];
  discarder.hand = [
    card(72892473, 'Card Destruction', 'Spell Card', { ownerId: 11, instanceId: 'card-destruction-cockroach' }),
    card(33413638, 'Cockroach Knight', 'Effect Monster', { ownerId: 11, instanceId: 'cockroach-discarded', atk: 800, def: 900, race: 'Insect' }),
    card(300204, 'Discard Filler', 'Normal Monster', { ownerId: 11, instanceId: 'discard-filler' })
  ];
  const cardDestruction = applyAction(discardGame, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(cardDestruction.ok, true, cardDestruction.reason);
  assert.equal(discardGame.chain, null);
  assert.equal(discarder.deck.at(-1)?.instanceId, 'cockroach-discarded', 'não é comprado por Card Destruction; retorna ao topo após a compra');
  assert.equal(discarder.graveyard.some(item => item.instanceId === 'cockroach-discarded'), false);
  assert.ok(discardGame.log.some(entry => /Cockroach Knight.*retornou ao topo do Deck/.test(entry.message || '')));
});
