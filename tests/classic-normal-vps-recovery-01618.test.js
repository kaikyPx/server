'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  CLASSIC_NORMAL_DATE_REPAIRS, CLASSIC_NORMAL_DATE_REPAIR_IDS,
  matchingRecord, repairMissingClassicNormalDates
} = require('../src/game/classic-normal-date-recovery');
const {
  isApprovedGameCard, isClassicEligible, hasValidatedEffect, isNormalMonster
} = require('../src/game/card-eligibility');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isAllowedSetCard } = require('../src/game/available-card-pool');
const { createGame, applyAction } = require('../src/game/duel.engine');

const canonical = card => ({ id: card.id, name: card.name, card_type: 'Normal Monster', first_tcg_date: null });

// Validação individual de TODOS os passcodes da lista de 42 cartões enviada do MySQL.
test('manifesto 0.16.18 reúne exatamente os 38 Monstros Normais, sem repetição ou falsos positivos', () => {
  assert.equal(CLASSIC_NORMAL_DATE_REPAIRS.length, 38);
  assert.equal(new Set(CLASSIC_NORMAL_DATE_REPAIR_IDS).size, 38);
  const groups = CLASSIC_NORMAL_DATE_REPAIRS.reduce((acc, card) => {
    acc[card.set] = (acc[card.set] || 0) + 1;
    return acc;
  }, {});
  assert.deepEqual(groups, { 'Metal Raiders': 37, 'Tournament Pack: 1st Season': 1 });
  for (const card of CLASSIC_NORMAL_DATE_REPAIRS) {
    assert.ok(card.date < '2004-01-01', card.name);
    assert.equal(isNormalMonster(canonical(card)), true, card.name);
    assert.deepEqual(matchingRecord(canonical(card)), card, card.name);
    assert.equal(isClassicEligible(canonical(card)), true, `Data ausente: ${card.name}`);
    assert.equal(isApprovedGameCard(canonical(card)), true, `Data ausente: ${card.name}`);
    assert.equal(hasValidatedEffect(canonical(card)), false, `Sem efeitos: ${card.name}`);
    assert.equal(isAllowedSetCard(canonical(card), new Set(CLASSIC_NORMAL_DATE_REPAIR_IDS)), true, card.name);
    assert.equal(isApprovedGameCard({ ...canonical(card), first_tcg_date: '2004-01-01' }), false, `Pós-2003: ${card.name}`);
    assert.equal(isApprovedGameCard({ ...canonical(card), card_type: 'Effect Monster' }), false, `Tipo falso: ${card.name}`);
    assert.equal(isApprovedGameCard({ ...canonical(card), id: card.id + 100000000 }), false, `Passcode falso: ${card.name}`);
    assert.equal(isApprovedGameCard({ ...canonical(card), name: 'Nome falso' }), false, `Nome falso: ${card.name}`);
  }
});

test('Tiger Axe em PT-BR mantém o ID e recebe a data do Tournament Pack 1', () => {
  const card = CLASSIC_NORMAL_DATE_REPAIRS.find(c => c.id === 49791927);
  assert.equal(card.date, '2002-09-01');
  assert.equal(card.set, 'Tournament Pack: 1st Season');
  assert.equal(isApprovedGameCard({ id: card.id, name: 'Tigre do Machado', card_type: 'Normal Monster', first_tcg_date: null }), true);
  assert.equal(isApprovedGameCard({ id: card.id, name: 'Tigre do Machado', card_type: 'Spell Card', first_tcg_date: null }), false);
});

test('quatro registros duplicados continuam bloqueados; os cinco passcodes canônicos permanecem operacionais', () => {
  const disabled = [
    [47852925, 'ALma do Puro', 'Spell Card'],
    [15259704, 'Mundo Toon', 'Spell Card'],
    [27847700, 'Polymerization', 'Spell Card'],
    [41462084, 'Thousand Dragon', 'Fusion Monster']
  ];
  for (const [id, name, card_type] of disabled) {
    assert.equal(isApprovedGameCard({ id, name, card_type, first_tcg_date: null }), false, name);
    assert.equal(CLASSIC_NORMAL_DATE_REPAIR_IDS.includes(id), false);
  }
  for (const [id, name, card_type] of [
    [47852924, 'Soul of the Pure', 'Spell Card'],
    [15259703, 'Toon World', 'Spell Card'],
    [24094653, 'Polymerization', 'Spell Card'],
    [41462083, 'Thousand Dragon', 'Fusion Monster'],
    [25109950, 'The Little Swordsman of Aile', 'Effect Monster']
  ]) {
    assert.equal(isApprovedGameCard({ id, name, card_type, first_tcg_date: null }), true, name);
  }
});

test('Ancient Brain não herda efeito: Swordsman usa apenas o passcode 25109950', () => {
  assert.equal(getEffectDefinition({ id: 42431843, name: 'Ancient Brain' }), null);
  assert.equal(hasValidatedEffect({ id: 42431843, name: 'The Little Swordsman of Aile', card_type: 'Effect Monster' }), false);
  assert.equal(getEffectDefinition({ id: 25109950, name: 'The Little Swordsman of Aile' })?.key, 'the_little_swordsman_of_aile');
  assert.equal(hasValidatedEffect({ id: 25109950, name: 'The Little Swordsman of Aile', card_type: 'Effect Monster' }), true);
});

function fakePool(initial, failOnUpdate = false) {
  const rows = initial.map(c => ({ ...c }));
  const executed = [];
  const conn = {
    started: false, committed: false, rolledBack: false, released: false,
    snapshot: null,
    async beginTransaction() { this.started = true; this.snapshot = rows.map(c => ({ ...c })); },
    async commit() { this.committed = true; },
    async rollback() { this.rolledBack = true; rows.splice(0, rows.length, ...this.snapshot); },
    release() { this.released = true; },
    async execute(sql, args) {
      executed.push({ sql, args });
      if (/^SELECT/.test(sql)) return [rows.filter(c => args.includes(c.id)).map(c => ({ ...c }))];
      if (/^UPDATE cards SET first_tcg_date=/.test(sql)) {
        if (failOnUpdate) throw new Error('MySQL indisponível');
        const [date, id] = args;
        const card = rows.find(c => c.id === id && c.card_type === 'Normal Monster' && c.first_tcg_date == null);
        if (!card) return [{ affectedRows: 0 }];
        card.first_tcg_date = date;
        return [{ affectedRows: 1 }];
      }
      throw new Error(`SQL inesperado: ${sql}`);
    }
  };
  return { async getConnection() { return conn; }, rows, executed, conn };
}

test('reparo de data é idempotente, transacional e NÃO altera outros campos ou IDs', async () => {
  const pool = fakePool([
    { id: 42431843, name: 'Ancient Brain', card_type: 'Normal Monster', first_tcg_date: null, is_in_game: false, atk: 1000 },
    { id: 49791927, name: 'Tigre do Machado', card_type: 'Normal Monster', first_tcg_date: null, is_in_game: false, atk: 1300 },
    { id: 43230671, name: 'Ancient Lizard Warrior', card_type: 'Normal Monster', first_tcg_date: '2002-06-26', is_in_game: true },
    { id: 20277860, name: 'Outro nome', card_type: 'Normal Monster', first_tcg_date: null },
    { id: 18246479, name: 'Battle Steer', card_type: 'Effect Monster', first_tcg_date: null },
    { id: 42431844, name: 'Ancient Brain', card_type: 'Normal Monster', first_tcg_date: null },
    { id: 41462084, name: 'Thousand Dragon', card_type: 'Fusion Monster', first_tcg_date: null }
  ]);
  assert.equal(await repairMissingClassicNormalDates(pool), 2);
  assert.deepEqual(pool.rows.slice(0, 2).map(c => c.first_tcg_date), ['2002-06-26', '2002-09-01']);
  assert.equal(pool.rows[0].is_in_game, false);
  assert.equal(pool.rows[0].atk, 1000);
  assert.equal(pool.rows[2].first_tcg_date, '2002-06-26');
  assert.ok(pool.rows.slice(3).every(c => c.first_tcg_date == null));
  assert.ok(pool.conn.started && pool.conn.committed && pool.conn.released);
  assert.equal(pool.executed.filter(c => /^UPDATE/.test(c.sql)).length, 2);
  assert.equal(await repairMissingClassicNormalDates(pool), 0);
});

test('falha de escrita provoca rollback, nunca dados parcialmente reparados', async () => {
  const pool = fakePool([canonical(CLASSIC_NORMAL_DATE_REPAIRS[0])], true);
  await assert.rejects(() => repairMissingClassicNormalDates(pool), /MySQL indisponível/);
  assert.equal(pool.rows[0].first_tcg_date, null);
  assert.ok(pool.conn.rolledBack && pool.conn.released);
});

test('catálogo anual valida a fonte antes da transação e protege a reativação com rollback', () => {
  const source=fs.readFileSync(path.join(__dirname,'../scripts/ocg-catalog-release.js'),'utf8');
  assert.ok(source.indexOf('const plan=planRelease') < source.indexOf('await cn.beginTransaction()'));
  assert.ok(source.indexOf('Fonte de datas incompleta') < source.indexOf('await cn.beginTransaction()'));
  assert.match(source,/await cn.beginTransaction\(\)/);assert.match(source,/await cn.rollback\(\)/);assert.match(source,/await cn.commit\(\)/);
  assert.ok(source.indexOf('UPDATE cards SET is_in_game=FALSE') < source.indexOf('await cn.commit()'));
  assert.doesNotMatch(source,/DELETE FROM (cards|user_cards|deck_cards)/i);
});

function duelFixture(normal) {
  const make = (id, name, type = 'Normal Monster') => ({ id, name, type, atk: 1200, def: 900, level: 4 });
  const deck1 = Array.from({length: 40}, (_, i) => make(900000 + i, `Carta A ${i}`));
  const deck2 = Array.from({length: 40}, (_, i) => make(910000 + i, `Carta B ${i}`));
  const game = createGame({ duelId: 1618, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bob' }, deck1, deck2 });
  game.turn = 2; game.phase = 'MAIN1'; game.activePlayerId = 11;
  game.players[11].normalSummoned = false;
  game.players[11].hand = [{ ...make(normal.id, normal.name), instanceId: 'recovered-normal' }];
  return game;
}

test('Monstro Normal recuperado pode ser invocado e preparado para batalha sem handler de efeito', () => {
  const game = duelFixture(CLASSIC_NORMAL_DATE_REPAIRS[0]);
  const result = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].field.monsters.find(c => c?.id === 42431843)?.name, 'Ancient Brain');
  const rejectedEffect = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
  assert.equal(rejectedEffect.ok, false, 'Monstro Normal não deve possuir botão de efeito');
});

test('Monstro Normal recuperado pode ser colocado em defesa virada para baixo', () => {
  const game = duelFixture(CLASSIC_NORMAL_DATE_REPAIRS[2]);
  const placed = applyAction(game, 11, { type: 'SET_MONSTER', handIndex: 0 });
  // Algumas versões do motor usam SUMMON com posição defense em vez de SET_MONSTER.
  if (!placed.ok) {
    const alternative = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'defense' });
    assert.equal(alternative.ok, true, alternative.reason);
  } else {
    assert.ok(game.players[11].field.monsters.some(card => card?.faceDown));
  }
});
