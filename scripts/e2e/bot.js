'use strict';
// Oponente automático (conta B): entra na fila casual, joga o Jokenpô, deixa o adversário começar
// e passa todas as janelas e turnos sem atacar. Uso: node scripts/e2e/bot.js [--summon]
// --summon: invoca um monstro de nível ≤ 4 por turno na MP1 (para testar batalha).
const path = require('node:path');
const { root, baseUrl, readCredentials, login } = require('./lib');

// socket.io-client é dependência do frontend, não da raiz.
const { io } = require(require.resolve('socket.io-client', { paths: [path.join(root, 'frontend')] }));

const log = (...args) => console.log(new Date().toISOString().slice(11, 19), ...args);
const SUMMON = process.argv.includes('--summon');
const MULTI_SELECT_CHOICES =['effect_multi_target', 'effect_multi_choice', 'hand_limit_discard', 'psv_forced_requisition'];

async function main() {
  const accounts = readCredentials();
  if (!accounts?.b?.deckId) throw new Error('rode antes: node scripts/e2e/setup-accounts.js');
  const bot = accounts.b;
  const base = baseUrl();
  const { token, user } = await login(bot);
  const me = Number(user.id);

  const socket = io(base, { auth: { token }, transports: ['websocket'] });
  let lastRevision = -1;
  let timer = null;
  let matchId = null;
  let gotState = false;
  let summonedTurn = null;

  const emit = (event, payload) => socket.emit(event, payload, (ack) => {
    if (ack && ack.ok === false) log('ACK erro', event, JSON.stringify(payload), ack.error);
  });
  const pickHand = () => ['rock', 'paper', 'scissors'][Math.floor(Math.random() * 3)];
  const act = (state, action) => emit('duel:action', {
    duelId: state.duelId,
    expectedRevision: state.revision,
    actionId: `bot_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    action,
  });
  const finish = (code = 0) => { clearTimeout(timer); socket.close(); process.exitCode = code; };

  function decide(state) {
    if (state.status === 'finished') {
      log('FIM. vencedor', state.winnerId, state.finishReason);
      return finish();
    }
    const choice = state.pendingChoice;
    if (choice && !choice.waiting && Number(choice.playerId) === me) {
      if (choice.canDecline) return act(state, { type: 'RESOLVE_PENDING_CHOICE', decline: true });
      const ids = (choice.candidates || []).map((c) => c.choiceId);
      if (MULTI_SELECT_CHOICES.includes(choice.type)) {
        return act(state, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: ids.slice(0, Number(choice.minSelect || 1)) });
      }
      return act(state, { type: 'RESOLVE_PENDING_CHOICE', choiceId: ids[0] });
    }
    if (state.chain && Number(state.chain.priorityPlayerId) === me) return act(state, { type: 'CHAIN_PASS' });
    if (state.finalPhaseWindow && Number(state.finalPhaseWindow.playerId) === me) return act(state, { type: 'FINAL_PHASE_PASS' });
    const idle = !state.chain && !choice && !state.finalPhaseWindow && !state.pendingActivationReveal;
    // --summon: na MP1 invoca em ataque um monstro de nível ≤ 4 (um por turno), para testar batalha.
    if (SUMMON && idle && Number(state.activePlayerId) === me && state.phase === 'MAIN1' && summonedTurn !== state.turn) {
      const mine = state.players[String(me)];
      const freeSlot = (mine?.field?.monsters || []).some((m) => !m);
      const handIndex = (mine?.hand || []).findIndex((c) => /monster/i.test(String(c?.type || '')) && Number(c?.level || 0) > 0 && Number(c.level) <= 4);
      summonedTurn = state.turn;
      if (freeSlot && handIndex >= 0) {
        log('invocando', mine.hand[handIndex].name);
        return act(state, { type: 'SUMMON', handIndex, position: 'attack', tributeSlots: [] });
      }
    }
    if (idle && Number(state.activePlayerId) === me) {
      const next = state.phase === 'END' || state.phase === 'MAIN2' ? { type: 'END_TURN' } : { type: 'SELECT_PHASE', phase: 'END' };
      log('meu turno', state.turn, state.phase, '→', next.type, next.phase || '');
      return act(state, next);
    }
    return undefined;
  }

  // Espera o estado assentar antes de agir (animações e revelações chegam em sequência).
  function onState(state) {
    gotState = true;
    if (!state || state.revision === lastRevision) return;
    lastRevision = state.revision;
    clearTimeout(timer);
    timer = setTimeout(() => decide(state), 700);
  }

  socket.on('connect', () => {
    log('conectado como', user.username, 'em', base);
    socket.emit('duel:resume', {}, () => {});
    setTimeout(() => { if (!gotState) emit('match:find', { deckId: bot.deckId, ranked: false }); }, 1500);
  });
  socket.on('connect_error', (e) => log('connect_error', e.message));
  socket.on('match:waiting', (p) => log('fila:', p.message));
  socket.on('match:error', (p) => log('match:error', p.message));
  socket.on('match:ready', (p) => {
    matchId = p.matchId;
    log('jokenpô contra', p.opponent?.username);
    emit('duel:janken:choose', { matchId, round: 1, choice: pickHand() });
  });
  socket.on('duel:janken:result', (p) => {
    if (p.tie) {
      log('empate no jokenpô');
      return emit('duel:janken:choose', { matchId, round: Number(p.round) + 1, choice: pickHand() });
    }
    log('jokenpô vencedor', p.winnerId);
    if (Number(p.winnerId) === me) emit('duel:janken:turn-order', { matchId, order: 'second' });
    return undefined;
  });
  socket.on('duel:janken:turn-selected', (p) => log('ordem:', p.message));
  socket.on('duel:started', (p) => { log('duelo começou', p.state?.duelId); onState(p.state); });
  socket.on('duel:state', onState);
  socket.on('duel:visual-event', (e) => log('visual', e.type, e.cardName || ''));
  socket.on('duel:ended', (s) => { log('duel:ended, vencedor', s.winnerId); finish(); });
}

main().catch((error) => {
  console.error('BOT', error.message);
  process.exitCode = 1;
});
