'use strict';

// Desde a escolha de posição da Invocação-Especial (openSpecialSummonPositionChoice no motor),
// efeitos como Monster Reborn, Last Will ou Elegant Egotist só colocam o monstro no campo depois
// que o controlador escolhe Ataque ou Defesa. Cyber Jar usa a mesma etapa com o tipo
// cyber_jar_position, uma por monstro revelado de cada duelista. O helper resolve todas em sequência.
const POSITION_CHOICES = new Set(['special_summon_position', 'cyber_jar_position']);

function resolveSpecialSummonPositions(game, applyAction, position = 'attack') {
  const results = [];
  for (let guard = 0; guard < 12 && POSITION_CHOICES.has(game.pendingChoice?.type); guard += 1) {
    const { playerId } = game.pendingChoice;
    const result = applyAction(game, Number(playerId), { type: 'RESOLVE_PENDING_CHOICE', choiceId: position });
    results.push(result);
    if (!result.ok) break;
  }
  return results;
}

module.exports = { resolveSpecialSummonPositions };
