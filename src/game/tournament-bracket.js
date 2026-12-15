'use strict';

function shuffle(values, random = Math.random) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const swap = Math.max(0, Math.min(index, Math.floor(random() * (index + 1))));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

function nextPowerOfTwo(value) {
  let result = 1;
  while (result < value) result *= 2;
  return result;
}

/**
 * Gera a primeira rodada eliminatória. Byes também são sorteados, e não
 * atribuídos pela ordem de inscrição. Exige 4 participantes para garantir
 * uma partida de terceiro lugar e um pódio coerente.
 */
function createInitialRound(playerIds, random = Math.random) {
  const unique = [...new Set((playerIds || []).map(Number).filter(id => Number.isSafeInteger(id) && id > 0))];
  if (unique.length < 4) throw new Error('São necessários pelo menos 4 jogadores para iniciar o torneio.');
  if (unique.length > 64) throw new Error('O torneio aceita no máximo 64 jogadores.');

  const shuffled = shuffle(unique, random);
  const bracketSize = nextPowerOfTwo(shuffled.length);
  const byeCount = bracketSize - shuffled.length;
  const byePlayers = shuffle(shuffled.slice(0, byeCount), random);
  const playing = shuffle(shuffled.slice(byeCount), random);
  const entries = [];
  for (let index = 0; index < playing.length; index += 2) {
    entries.push({ player1Id: playing[index], player2Id: playing[index + 1], isBye: false });
  }
  for (const playerId of byePlayers) entries.push({ player1Id: playerId, player2Id: null, isBye: true });

  return {
    playerIds: shuffled,
    seeds: Object.fromEntries(shuffled.map((id, index) => [id, index + 1])),
    bracketSize,
    roundsCount: Math.log2(bracketSize),
    byeCount,
    matches: shuffle(entries, random)
  };
}

const DEFAULT_TOURNAMENT_PRIZES = Object.freeze([
  Object.freeze({ placement: 1, coins: 1000, chips: 25 }),
  Object.freeze({ placement: 2, coins: 600, chips: 15 }),
  Object.freeze({ placement: 3, coins: 300, chips: 10 })
]);

function getTournamentWinnerPrizes(placement) {
  return DEFAULT_TOURNAMENT_PRIZES.find(prize => prize.placement === Number(placement)) || null;
}

function shouldResolveNoShow(waitMs, onlineIds, availableIds, permanentError = false, graceMs = 120_000) {
  if (permanentError || Number(waitMs) < Number(graceMs)) return false;
  if (!Array.isArray(onlineIds) || !Array.isArray(availableIds)) return false;
  if (onlineIds.length === 0) return true;
  return onlineIds.length === 1 && availableIds.length === 1
    && Number(onlineIds[0]) === Number(availableIds[0]);
}

module.exports = { shuffle, nextPowerOfTwo, createInitialRound, DEFAULT_TOURNAMENT_PRIZES, getTournamentWinnerPrizes, shouldResolveNoShow };
