'use strict';

// Recompensas concedidas apenas quando o resultado do duelo é confirmado no servidor.
const COIN_REWARDS = Object.freeze({
  ranked: Object.freeze({ win: 500, loss: 200 }),
  casual: Object.freeze({ win: 25, loss: 10 })
});
// Chips são uma moeda exclusiva do pódio de torneios, não recompensa por partidas.
const TOURNAMENT_CHIP_REWARDS = Object.freeze({ ranked: Object.freeze({ win: 0, loss: 0 }), casual: Object.freeze({ win: 0, loss: 0 }) });
// Pontuação competitiva fixa: independe do rating do adversário.
const RANKED_POINT_CHANGES = Object.freeze({ win: 30, loss: -20 });
function rankedPointsForMatch(won) { return won ? RANKED_POINT_CHANGES.win : RANKED_POINT_CHANGES.loss; }

function coinsForMatch(ranked, won) {
  const mode = ranked ? 'ranked' : 'casual';
  return COIN_REWARDS[mode][won ? 'win' : 'loss'];
}
function tournamentChipsForMatch(_ranked, _won) {
  return 0;
}
const { patentForRating } = require('./rank-tiers');

module.exports = { COIN_REWARDS, TOURNAMENT_CHIP_REWARDS, RANKED_POINT_CHANGES, rankedPointsForMatch, coinsForMatch, tournamentChipsForMatch, patentForRating };
