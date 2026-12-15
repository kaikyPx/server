const test = require('node:test');
const assert = require('node:assert/strict');
const { COIN_REWARDS, TOURNAMENT_CHIP_REWARDS, coinsForMatch, tournamentChipsForMatch, patentForRating } = require('../src/game/match-rewards');

test('recompensas de moedas variam por modo e resultado sem valores negativos', () => {
  assert.deepEqual(COIN_REWARDS, { ranked: { win: 500, loss: 200 }, casual: { win: 25, loss: 10 } });
  assert.equal(coinsForMatch(true, true), 500);
  assert.equal(coinsForMatch(true, false), 200);
  assert.equal(coinsForMatch(false, true), 25);
  assert.equal(coinsForMatch(false, false), 10);
  for (const value of [coinsForMatch(true, true), coinsForMatch(true, false), coinsForMatch(false, true), coinsForMatch(false, false)]) assert.ok(value > 0);
});

test('Chips de Torneio não são concedidos em partidas comuns nem ranqueadas', () => {
  assert.deepEqual(TOURNAMENT_CHIP_REWARDS, { ranked: { win: 0, loss: 0 }, casual: { win: 0, loss: 0 } });
  for (const ranked of [true, false]) for (const won of [true, false]) assert.equal(tournamentChipsForMatch(ranked, won), 0);
});

test('patente segue as mesmas faixas mostradas no perfil', () => {
  for (const [points, patent] of [[0,'Aprendiz'],[800,'Aprendiz'],[801,'Duelista'],[2000,'Duelista'],[2001,'Campeão'],[3500,'Campeão'],[3501,'Mestre'],[5000,'Mestre'],[5001,'Lenda'],[8000,'Lenda'],[8001,'Faraó'],['rating inválido','Aprendiz']]) assert.equal(patentForRating(points),patent);
});
