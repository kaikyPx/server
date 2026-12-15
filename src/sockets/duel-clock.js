'use strict';
// Relógios autoritativos. Nunca confiar no horário ou no cronômetro enviados pelo cliente.
const TURN_DURATION_MS = 120000;
const RESPONSE_DURATION_MS = 30000;

function opponentResponsePlayer(game) {
  if (!game || game.status !== 'active') return null;
  if (game.engine==='ocgcore') return require('../game/ocgcore.engine').responseMode(game);
  const activeId = Number(game.activePlayerId);
  // Obrigacoes de selecao prevalecem sobre prioridade/Final Phase. O jogador
  // da escolha e o unico capaz de liberar o duelo; nunca tente CHAIN_PASS aqui.
  if (game.pendingChoice && game.players[Number(game.pendingChoice.playerId)])
    return { playerId:Number(game.pendingChoice.playerId),action:'CHOICE_TIMEOUT' };
  if (game.pendingOfferingSummon && game.players[Number(game.pendingOfferingSummon.playerId)])
    return { playerId:Number(game.pendingOfferingSummon.playerId),action:'CHOICE_TIMEOUT' };
  // A corrente prevalece SEMPRE sobre a Final Phase, inclusive quando
  // a prioridade voltou ao proprio jogador do turno (Chain Destruction etc.).
  if (game.chain && game.players[Number(game.chain.priorityPlayerId)])
    return { playerId:Number(game.chain.priorityPlayerId),action:'CHAIN_PASS' };
  if (game.finalPhaseWindow && Number(game.finalPhaseWindow.playerId) !== activeId
      && game.players[Number(game.finalPhaseWindow.playerId)]) {
    return { playerId: Number(game.finalPhaseWindow.playerId), action: 'FINAL_PHASE_PASS' };
  }
  return null;
}

function syncDuelClock(game, now = Date.now()) {
  if (!game || game.status !== 'active') {
    if (game?.duelClock) game.duelClock.deadlineAt = null;
    return game?.duelClock || null;
  }
  const activeId = Number(game.activePlayerId);
  const response = opponentResponsePlayer(game);
  const desiredMode = response ? 'response' : 'turn';
  const desiredPlayerId = response?.playerId ?? activeId;
  let clock = game.duelClock;
  if (!clock || clock.turn !== Number(game.turn) || clock.turnPlayerId !== activeId) {
    clock = game.duelClock = {
      turn: Number(game.turn), turnPlayerId: activeId, turnRemainingMs: TURN_DURATION_MS,
      mode: desiredMode, playerId: desiredPlayerId,
      responseAction: response?.action || null,
      deadlineAt: now + (response ? RESPONSE_DURATION_MS : TURN_DURATION_MS)
    };
    return clock;
  }
  if (clock.mode !== desiredMode || clock.playerId !== desiredPlayerId ||
      (desiredMode === 'response' && clock.responseAction !== response.action)) {
    if (clock.mode === 'turn') clock.turnRemainingMs = Math.max(0, clock.deadlineAt - now);
    clock.mode = desiredMode;
    clock.playerId = desiredPlayerId;
    clock.responseAction = response?.action || null;
    clock.deadlineAt = now + (response ? RESPONSE_DURATION_MS : clock.turnRemainingMs);
  } else if (clock.mode === 'turn') {
    clock.turnRemainingMs = Math.max(0, clock.deadlineAt - now);
  }
  return clock;
}

function clockExpired(game, now = Date.now()) {
  return game?.status === 'active' && Boolean(game.duelClock?.deadlineAt != null)
    && now >= Number(game.duelClock.deadlineAt);
}

function publicDuelClock(game, now = Date.now()) {
  const clock = game?.duelClock;
  if (!clock) return null;
  return {
    mode: clock.mode, playerId: clock.playerId, turnPlayerId: clock.turnPlayerId,
    turn: clock.turn, deadlineAt: clock.deadlineAt, serverNow: now,
    remainingMs: clock.deadlineAt == null ? 0 : Math.max(0, clock.deadlineAt - now),
    turnRemainingMs: clock.mode === 'turn' ? Math.max(0, clock.deadlineAt - now) : clock.turnRemainingMs,
    turnDurationMs: TURN_DURATION_MS, responseDurationMs: RESPONSE_DURATION_MS
  };
}

module.exports = { TURN_DURATION_MS, RESPONSE_DURATION_MS, opponentResponsePlayer, syncDuelClock, clockExpired, publicDuelClock };
