const { pool } = require('../config/database');
const { verifyToken } = require('../middleware/auth');
const { socketSessionToken } = require('./socket-auth');
const { duelHistoryFor, createGame, applyAction, completePendingActivationReveal, viewFor, PHASE_LABELS, ACTIVATION_REVEAL_DELAY_MS, closeGame, validateLoadedDeck, visualEventsFor } = require('../game/ocgcore.engine');
const { applyScoreDelta } = require('../game/competitive-score-floor');
const { rankedPointsForMatch, coinsForMatch, tournamentChipsForMatch, patentForRating } = require('../game/match-rewards');
const { ensureGameCatalog } = require('../services/game-catalog.service');
const { validateDeckCardLimits } = require('../game/banlist');
const { loadTournamentBanlist } = require('../services/tournament-banlist.service');
const { validateTournamentAttribute } = require('../game/tournament-attribute');
const { validateTournamentDeck } = require('../game/tournament-banlist');
const { isJankenChoice, resolveJanken, JANKEN_CHOICE_DURATION_MS, JANKEN_TURN_DECISION_MS, selectExpiredJankenChoices } = require('../game/janken');
const { randomUUID, randomInt } = require('node:crypto');
const AI_ID_BASE=2**52;
const botConfig=()=>require('../game/bot-config').getConfig(process.env);
const aiEnabled=()=>require('../game/bot-config').active(botConfig());
let botRotation=0;
const { syncDuelClock, clockExpired, RESPONSE_DURATION_MS } = require('./duel-clock');
const { applyTournamentMatchResult, markTournamentMatchActive, resetTournamentMatchToReady, broadcastTournamentUpdate } = require('../services/tournament.service');

// Presença de duelo por conta: toda guia/dispositivo da conta fica sabendo quando
// existe jokenpô ou duelo em andamento. Os mapas abaixo marcam a conta como "suja"
// a cada mudança e um único push por conta sai no fim do tick (sem rebind de socket).
let presenceIo = null;
const presenceDirty = new Set();
let presenceFlushScheduled = false;
function markPresenceDirty(userId) {
  const id = Number(userId);
  if (!Number.isSafeInteger(id) || id <= 0) return;
  presenceDirty.add(id);
  if (presenceFlushScheduled) return;
  presenceFlushScheduled = true;
  Promise.resolve().then(flushDuelPresence);
}
function flushDuelPresence() {
  presenceFlushScheduled = false;
  const ids = [...presenceDirty];
  presenceDirty.clear();
  if (!presenceIo || typeof presenceIo.to !== 'function') return;
  for (const id of ids) presenceIo.to(`user:${id}`).emit('duel:presence', duelPresenceFor(id));
}
class PresenceTrackedMap extends Map {
  set(key, value) { const result = super.set(key, value); markPresenceDirty(key); return result; }
  delete(key) { const removed = super.delete(key); if (removed) markPresenceDirty(key); return removed; }
}

const queue = [];
// Virtual duelists have no authentication, socket, wallet, or SQL user.
const aiPreparing = new Set();
const aiTimers = new Map();
let aiSerial = 0;
function nextVirtualId(){return AI_ID_BASE + Date.now()*1024 + (++aiSerial % 1024);}
function aiCount(){return [...pendingMatches.values()].filter(p=>p.ai).length+[...games.values()].filter(g=>g.ai&&g.status==='active').length+aiPreparing.size;}
function setBotJanken(pending){if(pending.ai)pending.choices[pending.ai.userId]=['rock','paper','scissors'][randomInt(3)];}

const pendingMatchSearches = new Set();
// 0.16.146: convites diretos de duelo casual (efêmeros, sem nova fila).
const socialDuelInvites = new Map();
const SOCIAL_DUEL_INVITE_MS = 60000;
const socialDuelPreparing = new Set();
const games = new Map();
const playerToDuel = new PresenceTrackedMap();
const pendingMatches = new Map();
const playerToPendingMatch = new PresenceTrackedMap();
const sternMysticRevealTimers = new Map();
const privateCardRevealTimers = new Map();
const duelClockTimers = new Map();
// 0.16.131 — coordenação em memória por partida. Cada ação possui um recibo
// reutilizável, inclusive se o ACK se perder durante a troca de rede/guia.
const duelWorkPending = new Map();
const duelActionReceipts = new Map();
const DUEL_RECEIPT_LIMIT = 512;

function currentDuelRevision(game) {
  return Number.isSafeInteger(game?.duelRevision) && game.duelRevision >= 0 ? game.duelRevision : 0;
}
function advanceDuelRevision(game) {
  game.duelRevision = currentDuelRevision(game) + 1;
  return game.duelRevision;
}
function publicDuelView(game, userId) {
  return { ...viewFor(game, userId), revision: currentDuelRevision(game), ...(game.ai?{aiPractice:!game.ranked,aiRanked:!!game.ranked}: {}) };
}
function cleanupFinishedDuelReceipts(game) {
  if (game.status !== 'finished' || game.receiptsCleanupScheduled) return;
  game.receiptsCleanupScheduled = true;
  // A janela de 5 min permite devolver ACKs atrasados da partida encerrada.
  const timer = setTimeout(() => { duelActionReceipts.delete(Number(game.duelId)); }, 300000);
  timer.unref?.();
}
function queueDuelWork(duelId, work) {
  const id = Number(duelId);
  const prior = duelWorkPending.get(id) || Promise.resolve();
  const result = prior.catch(() => {}).then(work);
  const barrier = result.then(() => {}, () => {});
  duelWorkPending.set(id, barrier);
  void barrier.then(() => { if (duelWorkPending.get(id) === barrier) duelWorkPending.delete(id); });
  return result;
}
function registerDuelActionReceipt(duelId, userId, payload) {
  const actionId = payload?.actionId;
  if (actionId == null) return { record: null }; // legado ainda autorizado
  if (typeof actionId !== 'string' || !/^[a-zA-Z0-9_-]{8,80}$/.test(actionId)) {
    return { error: 'Identificador da jogada inválido.' };
  }
  const revision = payload?.expectedRevision == null ? null : Number(payload.expectedRevision);
  if (revision !== null && (!Number.isSafeInteger(revision) || revision < 0)) {
    return { error: 'Versão do duelo inválida.' };
  }
  const key = `${Number(userId)}:${actionId}`;
  const signature = JSON.stringify({ action: payload?.action || {}, expectedRevision: revision });
  let records = duelActionReceipts.get(Number(duelId));
  if (!records) { records = new Map(); duelActionReceipts.set(Number(duelId), records); }
  const previous = records.get(key);
  if (previous) {
    if (previous.signature !== signature) return { error: 'Esta identificação já foi usada para outra jogada.' };
    return { record: previous, duplicate: true };
  }
  while (records.size >= DUEL_RECEIPT_LIMIT) {
    const oldest = records.keys().next().value;
    if (!records.get(oldest)?.completed) break; // não retirar ação pendente
    records.delete(oldest);
  }
  const record = { signature, promise: null, completed: false };
  records.set(key, record);
  return { record, duplicate: false };
}

async function loadDeckForDuel(userId, deckId, tournamentId = null) {
  await ensureGameCatalog();
  if (!require('../../engine/ocgcore/driver').health().ready) throw Error('Motor de duelos indisponível.');
  const [deckRows] = await pool.execute('SELECT id, name FROM decks WHERE id=? AND user_id=?', [deckId, userId]);
  if (!deckRows.length) throw new Error('O deck selecionado não pertence à sua conta.');
  const [disabledRows] = await pool.execute(`SELECT c.name, dc.card_id FROM deck_cards dc
    LEFT JOIN cards c ON c.id=dc.card_id WHERE dc.deck_id=? AND (c.id IS NULL OR c.is_in_game=FALSE) LIMIT 5`, [deckId]);
  if (disabledRows.length) {
    const names = disabledRows.map(row => row.name || `#${row.card_id}`).join(', ');
    throw new Error(`O deck contém cartas fora do catálogo liberado (${names}). Abra o construtor, remova essas cartas e salve o deck novamente.`);
  }
  const [ownershipRows] = await pool.execute(`SELECT dc.card_id, SUM(dc.quantity) AS deck_quantity,
    COALESCE((SELECT SUM(uc.quantity) FROM user_cards uc WHERE uc.user_id=? AND uc.card_id=dc.card_id), 0) AS owned_quantity
    FROM deck_cards dc WHERE dc.deck_id=? GROUP BY dc.card_id`, [userId, deckId]);
  const unavailable = ownershipRows.find(row => Number(row.deck_quantity) > Number(row.owned_quantity));
  if (unavailable) throw new Error('O deck contém cartas que não estão mais na coleção em quantidade suficiente. Abra packs ou compre as cópias que faltam.');
  const [rows] = await pool.execute(`SELECT dc.card_id, dc.quantity, dc.deck_section,
    c.name, c.card_type, c.frame_type, c.description, c.atk, c.def, c.level_value, c.image_url, c.attribute_value, c.race
    FROM deck_cards dc JOIN cards c ON c.id=dc.card_id
    WHERE dc.deck_id=? ORDER BY dc.deck_section, c.name`, [deckId]);
  // Verifica Main + Extra + Side em conjunto, incluindo decks antigos/preconstruídos.
  const banlistTotals = new Map();
  const banlistNames = new Map();
  for (const row of rows) {
    const id = Number(row.card_id);
    banlistTotals.set(id, (banlistTotals.get(id) || 0) + Number(row.quantity || 0));
    banlistNames.set(id, row.name);
  }
  const snapshot = tournamentId ? await loadTournamentBanlist(pool, tournamentId) : null;
  validateTournamentAttribute(rows, snapshot?.requiredAttribute);
  const banlistValidation = snapshot ? validateTournamentDeck(banlistTotals, banlistNames, snapshot) : validateDeckCardLimits(banlistTotals, banlistNames);
  if (!banlistValidation.ok) throw new Error(`O deck não é legal no formato TCG Advanced (${snapshot ? 'banlist exclusiva do torneio' : 'banlist global'}): ${banlistValidation.error} Abra o Deck Lab e ajuste as cópias.`);
  const main = [];
  const extra = [];
  const side = [];
  for (const row of rows) {
    if (!['main', 'extra', 'side'].includes(row.deck_section)) continue;
    for (let i = 0; i < Number(row.quantity); i++) {
      const card = {
        id: Number(row.card_id), name: row.name, type: row.card_type, frameType: row.frame_type,
        description: row.description, atk: row.atk, def: row.def, level: row.level_value,
        imageUrl: row.image_url, attribute: row.attribute_value, race: row.race
      };
      if (row.deck_section === 'main') main.push(card);
      else if (row.deck_section === 'extra') extra.push(card);
      else side.push(card);
    }
  }
  if (main.length < 40 || main.length > 60) throw new Error(`O deck principal precisa ter de 40 a 60 cartas para duelar. Este tem ${main.length}.`);
  if (extra.length > 15) throw new Error('O Extra Deck não pode passar de 15 cartas.');
  const invalidExtra = extra.find(card => !/(fusion|synchro|xyz|link)/i.test(card.type || ''));
  if (invalidExtra) throw new Error(`${invalidExtra.name} não pode ficar no Extra Deck.`);
  validateLoadedDeck(Number(userId),main,extra,side);
  return { id: Number(deckRows[0].id), name: deckRows[0].name, cards: main, extra };
}

async function writeEvent(duelId, playerId, eventType, payload, turn) {
  if (duelId >= AI_ID_BASE) return; // practice matches never touch SQL history
  try {
    await pool.execute('INSERT INTO duel_events (duel_id, turn_number, player_id, event_type, event_payload) VALUES (?, ?, ?, ?, ?)',
      [duelId, turn, playerId, eventType, JSON.stringify(payload || {})]);
  } catch (error) { console.warn('Não foi possível registrar evento de duelo:', error.message); }
}

function scheduleSternMysticRevealExpiry(io, game) {
  const reveal = game?.pendingSternMysticReveal;
  if (!reveal?.id || !Number.isFinite(Number(reveal.expiresAt))) return;
  const timerKey = `${Number(game.duelId)}:${String(reveal.id)}`;
  if (sternMysticRevealTimers.has(timerKey)) return;
  const timeout = setTimeout(() => {
    sternMysticRevealTimers.delete(timerKey);
    if (games.get(Number(game.duelId)) !== game
      || String(game.pendingSternMysticReveal?.id) !== String(reveal.id)) return;
    game.pendingSternMysticReveal = null;
    emitGame(io, game);
  }, Math.max(0, Number(reveal.expiresAt) - Date.now()));
  sternMysticRevealTimers.set(timerKey, timeout);
}

function schedulePrivateCardRevealExpiry(io, game) {
  const reveal = game?.pendingPrivateCardReveal;
  if (!reveal?.id || !Number.isFinite(Number(reveal.expiresAt))) return;
  const timerKey = `${Number(game.duelId)}:${String(reveal.id)}`;
  if (privateCardRevealTimers.has(timerKey)) return;
  const timeout = setTimeout(() => {
    privateCardRevealTimers.delete(timerKey);
    if (games.get(Number(game.duelId)) !== game
      || String(game.pendingPrivateCardReveal?.id) !== String(reveal.id)) return;
    game.pendingPrivateCardReveal = null;
    emitGame(io, game);
  }, Math.max(0, Number(reveal.expiresAt) - Date.now()));
  privateCardRevealTimers.set(timerKey, timeout);
}

function broadcastTournamentDuelProgress(io, game) {
  if (!game?.tournamentMatchId || !game?.tournamentId) return;
  io.to('tournaments:public').emit('tournament:duel-progress', {
    tournamentId: Number(game.tournamentId), matchId: Number(game.tournamentMatchId), duelId: Number(game.duelId),
    status: game.status, turn: Number(game.turn || 0), phase: game.phase || null,
    phaseLabel: PHASE_LABELS[game.phase] || game.phase || 'Duelo em andamento',
    activePlayerId: game.activePlayerId == null ? null : Number(game.activePlayerId),
    players: game.playerOrder.map(userId => ({ id: Number(userId), username: game.players[userId]?.username || 'Duelista', lifePoints: Number(game.players[userId]?.lifePoints || 0) }))
  });
}

function clearDuelClockTimer(duelId) {
  const pending = duelClockTimers.get(Number(duelId));
  if (pending) clearTimeout(pending);
  duelClockTimers.delete(Number(duelId));
}

// O prazo é conferido antes de cada jogada e também por um timer independente
// do navegador. Nenhuma desconexão, atualização de página ou troca de guia pausa o tempo.
async function expireDuelClock(io, game) {
  if (!game || game.status !== 'active' || !clockExpired(game)) return false;
  const clock = { ...game.duelClock };
  clearDuelClockTimer(game.duelId);
  if (clock.mode === 'response') {
    // Uma selecao obrigatoria nao tem auto-passe legal: após o prazo de resposta,
    // encerre por tempo ao inves de manter os dois jogadores presos na corrente.
    const actionType = clock.responseAction;
    if (actionType !== 'CHOICE_TIMEOUT') {
      const result = actionType ? applyAction(game, clock.playerId, {type:actionType}) : {ok:false,reason:'Resposta desconhecida'};
      if (result.ok) {
        advanceDuelRevision(game);
        game.log.push({ message: `${game.players[clock.playerId]?.username || 'O duelista'} não respondeu em ${RESPONSE_DURATION_MS / 1000} segundos; passou a prioridade automaticamente.` });
        void writeEvent(game.duelId, clock.playerId, 'RESPONSE_TIMEOUT', {action:actionType}, game.turn);
        syncDuelClock(game);
        if (game.status === 'finished') await finalizeTimedDuel(io, game);
        else emitGame(io, game);
        return true;
      }
      // Revelacao de Magia/Armadilha dura somente 0,7 s. Se o timer visual
      // se perder, finalize-a pelo servidor apos 3 s (sem mudar o cronometro).
      const reveal = game.pendingActivationReveal;
      if (reveal && Date.now()-Number(reveal.startedAt||0) < 3000) {
        game.duelClock.deadlineAt = Date.now() + 1000;
        emitGame(io, game);
        return false;
      }
      if (reveal?.id && completePendingActivationReveal(game,reveal.id).ok) advanceDuelRevision(game);
      // Prioridade e selecoes podem ter mudado durante a animacao/efeito.
      // Re-sincronize uma vez e NUNCA reinicie indefinidamente o prazo expirado.
      syncDuelClock(game);
      if (!clockExpired(game)) {emitGame(io,game);return false;}
      const fresh=game.duelClock;
      if (fresh.mode==='response' && fresh.responseAction !== 'CHOICE_TIMEOUT') {
        const recovery=applyAction(game,fresh.playerId,{type:fresh.responseAction});
        if (recovery.ok) {
          advanceDuelRevision(game);
          void writeEvent(game.duelId,fresh.playerId,'RESPONSE_TIMEOUT',{action:fresh.responseAction,recovered:true},game.turn);
          emitGame(io,game);
          return true;
        }
      }
      console.error(`Prazo de resposta expirado no duelo #${game.duelId}; evitando corrente bloqueada.`,result.reason);
    }
    const loserId=Number(game.duelClock?.playerId ?? clock.playerId);
    const winnerId=game.playerOrder.find(id=>Number(id)!==loserId);
    advanceDuelRevision(game);
    applyAction(game,loserId,{type:'SURRENDER'});
    game.status='finished';game.winnerId=Number(winnerId);
    game.finishReason=`${game.players[loserId]?.username||'O duelista'} não concluiu a resposta/seleção dentro do prazo. Vitória por tempo.`;
    game.winCondition='TIMEOUT';game.chain=null;game.pendingChoice=null;game.pendingOfferingSummon=null;
    game.log.push({message:game.finishReason,winnerId:game.winnerId});
    await writeEvent(game.duelId,loserId,'RESPONSE_TIMEOUT',{action:actionType,winnerId,reason:'TIMEOUT'},game.turn);
    await finalizeTimedDuel(io,game);
    emitGame(io,game);
    return true;
  }
  // A expiração do turno é derrota, não desistência nem partida abandonada.
  const loserId = Number(clock.mode === 'turn' ? clock.turnPlayerId : game.activePlayerId);
  const winnerId = game.playerOrder.find(id => Number(id) !== loserId);
  advanceDuelRevision(game);
  applyAction(game,loserId,{type:'SURRENDER'});
  game.status = 'finished';
  game.winnerId = Number(winnerId);
  game.finishReason = `${game.players[loserId]?.username || 'O duelista'} esgotou o tempo do turno. Vitória por tempo.`;
  game.winCondition = 'TIMEOUT';
  game.chain = null;
  game.log.push({ message: game.finishReason, winnerId: game.winnerId });
  await writeEvent(game.duelId, loserId, 'TURN_TIMEOUT', { winnerId: game.winnerId, reason: 'TIMEOUT' }, game.turn);
  await finalizeTimedDuel(io, game);
  emitGame(io, game);
  return true;
}

async function finalizeTimedDuel(io, game) {
  clearDuelClockTimer(game.duelId);
  closeGame(game);
  syncDuelClock(game);
  for (const id of game.playerOrder) playerToDuel.delete(id);
  try {
    await persistDuelResult(game, game.duelId, io);
    game.resultPersistenceError = false;
  } catch (error) {
    game.resultPersistenceError = true;
    console.error('Falha ao persistir resultado por tempo:', error.message);
  }
}

function scheduleDuelClock(io, game) {
  clearDuelClockTimer(game.duelId);
  if (game.status !== 'active') return;
  const clock = syncDuelClock(game);
  // O timer é agendado com o deadline original; não recria nem estende o prazo.
  const timer = setTimeout(() => {
    duelClockTimers.delete(Number(game.duelId));
    if (games.get(Number(game.duelId)) !== game || game.status !== 'active') return;
    void queueDuelWork(game.duelId, () => expireDuelClock(io, game))
      .catch(error => console.error('Erro no cronômetro do duelo:', error));
  }, Math.max(1, clock.deadlineAt - Date.now() + 2));
  timer.unref?.();
  duelClockTimers.set(Number(game.duelId), timer);
}

function emitGame(io, game) {
  syncDuelClock(game);
  scheduleDuelClock(io, game);
  scheduleSternMysticRevealExpiry(io, game);
  schedulePrivateCardRevealExpiry(io, game);
  broadcastTournamentDuelProgress(io, game);
  cleanupFinishedDuelReceipts(game);
  if(game.ai) scheduleBotDecision(io,game);
  for (const userId of game.playerOrder) {
    const socketId = game.players[userId].socketId;
    const socket = io.sockets.sockets.get(socketId);
    if (socket) socket.emit(game.status === 'finished' ? 'duel:ended' : 'duel:state', publicDuelView(game, userId));
  }
}

function clearPendingMatch(matchId) {
  const pending = pendingMatches.get(matchId);
  if (!pending) return null;
  if (pending.timer) clearTimeout(pending.timer);
  pending.timer = null;
  pendingMatches.delete(matchId);
  for (const entry of pending.players) {
    if (playerToPendingMatch.get(entry.userId) === matchId) playerToPendingMatch.delete(entry.userId);
  }
  return pending;
}

function cancelPendingMatch(io, matchId, exitingUserId, message = 'A disputa foi cancelada antes do início do duelo.') {
  const pending = clearPendingMatch(matchId);
  if (!pending) return false;
  if (pending.tournamentMatchId) resetTournamentMatchToReady(pending.tournamentMatchId).catch(() => {});
  for (const entry of pending.players) {
    if (Number(entry.userId) === Number(exitingUserId)) continue;
    const opponentSocket = io.sockets.sockets.get(entry.socketId);
    if (opponentSocket) opponentSocket.emit('match:cancelled', { message });
  }
  return true;
}

function startJankenRoundClock(io, pending) {
  if (pending.timer) clearTimeout(pending.timer);
  pending.deadlineAt = Date.now() + JANKEN_CHOICE_DURATION_MS;
  setBotJanken(pending);
  for (const entry of pending.players) markPresenceDirty(entry.userId);
  const round = pending.round;
  pending.timer = setTimeout(() => {
    if (pendingMatches.get(pending.id) !== pending || pending.status !== 'choosing' || pending.round !== round) return;
    void expireJankenRound(io, pending).catch(error => console.error('Erro no prazo do jokenpô:', error));
  }, JANKEN_CHOICE_DURATION_MS);
}

async function expireJankenRound(io, pending) {
  if (pendingMatches.get(pending.id) !== pending || pending.status !== 'choosing' || Date.now() < pending.deadlineAt) return false;
  // Sorteio apenas para quem não escolheu; as escolhas recebidas permanecem em segredo até a revelação.
  const automatic = selectExpiredJankenChoices(pending.players.map(entry => entry.userId), pending.choices);
  pending.choices = automatic.choices;
  await settleJankenRound(io, pending, automatic.autoSelectedUserIds);
  return true;
}

// Identidade pública do pareamento: nunca enviar cartas ou o conteúdo do deck.
function publicJankenPlayer(entry) {
  return { id: entry.userId, username: entry.username, avatarUrl: entry.avatarUrl || null,
    rating: entry.rating, deckboxKey: entry.deckboxKey || null };
}

// Resumo público do que a conta tem em andamento. Só leitura: nunca muda o socket
// vinculado ao duelo (isso continua sendo papel do duel:resume).
function duelPresenceFor(userId) {
  const id = Number(userId);
  const duelId = Number(playerToDuel.get(id));
  const game = Number.isSafeInteger(duelId) && duelId > 0 ? games.get(duelId) : null;
  if (game && game.status === 'active' && game.players?.[id]) {
    const opponentId = Number(game.playerOrder.find(candidate => Number(candidate) !== id));
    const opponent = game.players[opponentId];
    return {
      status: 'active', duelId, matchId: null, ranked: Boolean(game.ranked),
      tournament: Boolean(game.tournamentMatchId), deadlineAt: null, serverNow: Date.now(),
      opponent: opponent ? { id: opponentId, username: opponent.username, avatarUrl: opponent.avatarUrl || null,
        rating: game.ratingBefore?.[opponentId] == null ? null : Number(game.ratingBefore[opponentId]) } : null
    };
  }
  const pending = pendingMatches.get(playerToPendingMatch.get(id));
  const entry = pending?.players.find(candidate => Number(candidate.userId) === id);
  if (entry && ['choosing', 'deciding', 'resolved'].includes(pending.status)) {
    const opponent = pending.players.find(candidate => Number(candidate.userId) !== id);
    return {
      status: 'janken', duelId: null, matchId: pending.id, ranked: Boolean(pending.ranked),
      tournament: Boolean(pending.tournamentMatchId), deadlineAt: pending.deadlineAt || null, serverNow: Date.now(),
      opponent: opponent ? publicJankenPlayer(opponent) : null
    };
  }
  return { status: 'none', duelId: null, matchId: null, serverNow: Date.now(), opponent: null };
}

function startJankenTurnDecisionClock(io, pending) {
  if (pending.timer) clearTimeout(pending.timer);
  pending.deadlineAt = Date.now() + JANKEN_TURN_DECISION_MS;
  for (const entry of pending.players) markPresenceDirty(entry.userId);
  pending.timer = setTimeout(() => {
    if (pendingMatches.get(pending.id) !== pending || pending.status !== 'deciding') return;
    void expireJankenTurnDecision(io, pending).catch(error => console.error('Erro no prazo da ordem do turno:', error));
  }, JANKEN_TURN_DECISION_MS);
  pending.timer.unref?.();
}

async function completeJankenTurnDecision(io, pending, winnerChoice, automatic = false) {
  if (pendingMatches.get(pending.id) !== pending || pending.status !== 'deciding') return false;
  if (!['first', 'second'].includes(winnerChoice)) return false;
  pending.status = 'resolved';
  if (pending.timer) clearTimeout(pending.timer);
  pending.timer = null;
  pending.deadlineAt = null;
  const firstPlayerId = winnerChoice === 'first' ? Number(pending.jankenWinnerId)
    : Number(pending.players.find(player => Number(player.userId) !== Number(pending.jankenWinnerId)).userId);
  const first = pending.players.find(player => Number(player.userId) === firstPlayerId);
  pending.firstPlayerId = firstPlayerId;
  pending.winnerTurnChoice = winnerChoice;
  const result = { matchId: pending.id, winnerId: Number(pending.jankenWinnerId),
    winnerTurnChoice: winnerChoice, firstPlayerId, firstPlayerName: first.username,
    automatic, message: automatic ? `Tempo esgotado: ${first.username} começará o duelo.`
      : `${first.username} começará o duelo!` };
  for (const player of pending.players) {
    const socket = io.sockets.sockets.get(player.socketId);
    if (socket) socket.emit('duel:janken:turn-selected', result);
  }
  // Pequena pausa para ambos verem a decisão, sem manter a sala bloqueada.
  await new Promise(resolve => setTimeout(resolve, 1100));
  await startResolvedMatch(io, pending, firstPlayerId);
  return true;
}

async function expireJankenTurnDecision(io, pending) {
  if (pendingMatches.get(pending.id) !== pending || pending.status !== 'deciding'
    || Date.now() < pending.deadlineAt) return false;
  // Na ausência da decisão, usar a ordem tradicional sem travar o pareamento.
  return completeJankenTurnDecision(io, pending, 'first', true);
}

async function handleJankenTurnDecision(io, socket, payload = {}, callback = () => {}) {
  const pending = pendingMatches.get(String(payload.matchId || ''));
  const userId = Number(socket.data.userId);
  const entry = pending?.players.find(player => Number(player.userId) === userId);
  if (!pending || !entry || entry.socketId !== socket.id || playerToPendingMatch.get(userId) !== pending.id)
    return callback({ ok:false, error:'Esta disputa não pertence à sua sessão atual.' });
  if (pending.status !== 'deciding') return callback({ ok:false, error:'A ordem do duelo já foi definida.' });
  if (Number(pending.jankenWinnerId) !== userId)
    return callback({ ok:false, error:'Somente o vencedor do jokenpô pode escolher a ordem.' });
  if (!['first','second'].includes(payload.order))
    return callback({ ok:false, error:'Escolha começar ou jogar em segundo.' });
  if (Date.now() >= pending.deadlineAt) {
    await expireJankenTurnDecision(io, pending);
    return callback({ ok:false, error:'Tempo encerrado: o servidor definiu a ordem automaticamente.' });
  }
  callback({ ok:true, order:payload.order });
  await completeJankenTurnDecision(io, pending, payload.order);
}

function broadcastJankenStatus(io, pending) {
  for (const entry of pending.players) {
    const opponent = pending.players.find(candidate => Number(candidate.userId) !== Number(entry.userId));
    const playerSocket = io.sockets.sockets.get(entry.socketId);
    if (playerSocket) playerSocket.emit('duel:janken:update', {
      matchId: pending.id,
      myChoiceSubmitted: Boolean(pending.choices[entry.userId]),
      opponentReady: Boolean(opponent && pending.choices[opponent.userId]),
      round: pending.round, deadlineAt: pending.deadlineAt, serverNow: Date.now()
    });
  }
}

async function prepareMatch(io, entry1, entry2) {
  try {
    const [deck1, deck2] = await Promise.all([
      loadDeckForDuel(entry1.userId, entry1.deckId, entry1.tournamentId || null),
      loadDeckForDuel(entry2.userId, entry2.deckId, entry2.tournamentId || null)
    ]);
    const [userRows] = await pool.execute(
      'SELECT id, username, avatar_url, rating FROM users WHERE id IN (?, ?)',
      [entry1.userId, entry2.userId]
    );
    const publicById = new Map(userRows.map(row => [Number(row.id), row]));
    const firstUser = publicById.get(Number(entry1.userId));
    const secondUser = publicById.get(Number(entry2.userId));
    if (!firstUser || !secondUser) throw new Error('Não foi possível carregar o perfil dos dois duelistas.');

    const players = [
      { ...entry1, username: firstUser.username, avatarUrl: firstUser.avatar_url || null, rating: Number(firstUser.rating ?? 0), loadedDeck: deck1 },
      { ...entry2, username: secondUser.username, avatarUrl: secondUser.avatar_url || null, rating: Number(secondUser.rating ?? 0), loadedDeck: deck2 }
    ];
    // Revalida a patente com os pontos atuais, caso tenham mudado durante a espera.
    if (entry1.ranked && entry2.ranked && !entry1.tournamentMatchId && !entry2.tournamentMatchId &&
        !require('../game/ranked-matchmaking').canPair(players[0],players[1],Date.now())) {
      throw new Error('As patentes mudaram durante a busca. Busque outro adversário.');
    }
    // Exibe a deckbox do deck escolhido no jokenpô, mesmo antes da arena existir.
    // Se o catálogo opcional falhar, usar a arte padrão sem impedir o duelo.
    try {
      const equipment = await require('../game/cosmetics.appearance').getPublicEquipment(players.map(p => p.userId));
      for (const player of players) player.deckboxKey = equipment[player.userId]?.deckbox_key || null;
    } catch (error) { console.warn('Deckbox pública indisponível no pareamento:', error.message); }
    try {
      const [deckboxes] = await pool.execute(
        'SELECT user_id,deck_id,deckbox_key FROM game_deck_cosmetic_equipment WHERE (user_id=? AND deck_id=?) OR (user_id=? AND deck_id=?)',
        [players[0].userId, players[0].deckId, players[1].userId, players[1].deckId]);
      for (const row of deckboxes) {
        const player = players.find(p => Number(p.userId) === Number(row.user_id) && Number(p.deckId) === Number(row.deck_id));
        if (player) player.deckboxKey = row.deckbox_key || null;
      }
    } catch (error) { console.warn('Deckbox do deck indisponível no pareamento:', error.message); }
    if (players.some(entry => !io.sockets.sockets.get(entry.socketId))) {
      throw new Error('Um dos duelistas se desconectou durante o pareamento. Tente buscar outra partida.');
    }
    const tournamentMatchId = Number(entry1.tournamentMatchId || entry2.tournamentMatchId || 0) || null;
    const tournamentId = Number(entry1.tournamentId || entry2.tournamentId || 0) || null;
    if (tournamentMatchId && (Number(entry1.tournamentMatchId) !== Number(entry2.tournamentMatchId)
      || Number(entry1.tournamentId) !== Number(entry2.tournamentId))) {
      throw new Error('Os jogadores foram encaminhados para torneios diferentes.');
    }
    const pending = {
      id: randomUUID(), status: 'choosing', players, tournamentMatchId, tournamentId,
      ranked: !tournamentMatchId && Boolean(entry1.ranked && entry2.ranked),
      ratingBefore: { [Number(firstUser.id)]: Number(firstUser.rating ?? 0), [Number(secondUser.id)]: Number(secondUser.rating ?? 0) },
      choices: {}, round: 1
    };
    pendingMatches.set(pending.id, pending);
    for (const entry of players) playerToPendingMatch.set(entry.userId, pending.id);
    startJankenRoundClock(io, pending);

    for (const entry of players) {
      const opponent = players.find(candidate => Number(candidate.userId) !== Number(entry.userId));
      const playerSocket = io.sockets.sockets.get(entry.socketId);
      if (!playerSocket) {
        cancelPendingMatch(io, pending.id, entry.userId, 'O adversário desconectou antes de definir quem começa.');
        continue;
      }
      playerSocket.emit('match:ready', {
        matchId: pending.id, tournamentMatchId: pending.tournamentMatchId || null,
        deadlineAt: pending.deadlineAt, serverNow: Date.now(),
        me: publicJankenPlayer(entry),
        opponent: publicJankenPlayer(opponent)
      });
    }
    return { ok: true, tournamentMatchId: pending.tournamentMatchId || null };
  } catch (error) {
    const tournamentMatchId = Number(entry1.tournamentMatchId || entry2.tournamentMatchId || 0) || null;
    if (tournamentMatchId) resetTournamentMatchToReady(tournamentMatchId).catch(() => {});
    for (const entry of [entry1, entry2]) {
      const playerSocket = io.sockets.sockets.get(entry.socketId);
      if (playerSocket) playerSocket.emit('match:error', { message: error.message || 'Não foi possível preparar o duelo.' });
    }
    return { ok: false, permanentError: Boolean(tournamentMatchId), error: error.message };
  }
}

async function startResolvedMatch(io, pending, firstPlayerId) {
  if (!pending || pendingMatches.get(pending.id) !== pending || pending.status !== 'resolved') return;
  const first = pending.players.find(entry => Number(entry.userId) === Number(firstPlayerId));
  const second = pending.players.find(entry => Number(entry.userId) !== Number(firstPlayerId));
  if (!first || !second) {
    cancelPendingMatch(io, pending.id, null, 'Não foi possível determinar quem começaria o duelo.');
    return;
  }
  if(pending.ai) return startBotMatch(io,pending,first,second);
  let insertedDuelId = null;
  try {
    if (!io.sockets.sockets.get(first.socketId) || !io.sockets.sockets.get(second.socketId)) {
      // Janela curta para recuperar Wi-Fi depois da escolha do jokenpô.
      // Não prolonga a rodada nem cria partida sem os dois jogadores presentes.
      pending.startRetrySince ||= Date.now();
      if (Date.now() - pending.startRetrySince < 8000) {
        const retry = setTimeout(() => { void startResolvedMatch(io, pending, firstPlayerId); }, 600);
        retry.unref?.();
        return;
      }
      cancelPendingMatch(io, pending.id, null, 'Um dos duelistas não reconectou após definir quem começa.');
      return;
    }
    // A trava do singleton sincroniza a criação de duelos com o encerramento da temporada.
    // Nenhum novo ranqueado pode começar depois da data final ou após distribuição de prêmios.
    const creation=await pool.getConnection();let insert;
    try {
      await creation.beginTransaction();
      if(pending.ranked)await require('../services/competitive-seasons-016141.service').lockActiveSeasonForDuel(creation);
      [insert]=await creation.execute(
        'INSERT INTO duels (player1_id, player2_id, status, ranked, tournament_match_id, rating_before_p1, rating_before_p2, started_at) VALUES (?, ?, \'active\', ?, ?, ?, ?, UTC_TIMESTAMP())',
        [first.userId, second.userId, pending.ranked ? 1 : 0, pending.tournamentMatchId || null,
          pending.ratingBefore[first.userId] ?? 0, pending.ratingBefore[second.userId] ?? 0]
      );
      await creation.commit();
    }catch(error){await creation.rollback();throw error;}finally{creation.release();}
    insertedDuelId = Number(insert.insertId);
    if (pendingMatches.get(pending.id) !== pending || !io.sockets.sockets.get(first.socketId) || !io.sockets.sockets.get(second.socketId)) {
      await pool.execute('UPDATE duels SET status=\'abandoned\', finished_at=UTC_TIMESTAMP() WHERE id=?', [insertedDuelId]);
      clearPendingMatch(pending.id);
      if (pending.tournamentMatchId) resetTournamentMatchToReady(pending.tournamentMatchId).catch(() => {});
      return;
    }
    // Aparências pertencem a cada jogador, são públicas e não afetam a mecânica.
    let appearances = {};
    try { appearances = await require('../game/cosmetics.appearance').getPublicEquipment([first.userId, second.userId]); }
    catch (error) { console.warn('Aparências não disponíveis no início do duelo:', error.message); }
    // Reutiliza a deckbox do pareamento (inclusive a escolha padrão nula).
    // A identidade visual da partida permanece igual no jokenpô e no resultado.
    for (const entry of [first, second]) {
      appearances[entry.userId] ??= {};
      appearances[entry.userId].deckbox_key = entry.deckboxKey || null;
    }
    const [eligibleCards] = await pool.execute('SELECT id FROM cards WHERE is_in_game=TRUE');
    const game = createGame({
      allowedCardIds: eligibleCards.map(row=>Number(row.id)),
      duelId: insertedDuelId,
      user1: { id: first.userId, username: first.username, avatarUrl: first.avatarUrl, cosmetics: appearances[first.userId] || {} },
      user2: { id: second.userId, username: second.username, avatarUrl: second.avatarUrl, cosmetics: appearances[second.userId] || {} },
      deck1: first.loadedDeck.cards, deck2: second.loadedDeck.cards,
      extraDeck1: first.loadedDeck.extra, extraDeck2: second.loadedDeck.extra,
      ranked: pending.ranked, ratingBefore: pending.ratingBefore
    });
    for (const entry of [first, second]) game.players[entry.userId].socketId = entry.socketId;
    clearPendingMatch(pending.id);
    if (pending.tournamentMatchId) game.tournamentMatchId = Number(pending.tournamentMatchId);
    if (pending.tournamentId) game.tournamentId = Number(pending.tournamentId);
    game.monitorStartedAt = Date.now();
    games.set(game.duelId, game);
    syncDuelClock(game);
    scheduleDuelClock(io, game);
    playerToDuel.set(first.userId, game.duelId);
    playerToDuel.set(second.userId, game.duelId);
    if (pending.tournamentMatchId) {
      try { await markTournamentMatchActive(pending.tournamentMatchId, game.duelId); }
      catch (error) { console.error('Falha ao marcar partida de torneio como ativa:', error.message); }
      broadcastTournamentDuelProgress(io, game);
    }
    for (const entry of [first, second]) {
      const playerSocket = io.sockets.sockets.get(entry.socketId);
      if (playerSocket) {
        playerSocket.data.duelId = game.duelId;
        const opponent = entry.userId === first.userId ? second : first;
        playerSocket.emit('duel:started', {
          state: publicDuelView(game, entry.userId), opponent: opponent.username,
          firstPlayer: first.username, firstPlayerId: first.userId, startedByJanken: true
        });
      }
    }
    if(game.status==='finished'){await finalizeTimedDuel(io,game);emitGame(io,game);}
    await writeEvent(game.duelId, first.userId, 'DUEL_STARTED', {
      players: [first.userId, second.userId], firstPlayerId: first.userId,
      firstPlayerMethod: 'janken', jankenWinnerId: pending.jankenWinnerId,
      winnerTurnChoice: pending.winnerTurnChoice || 'first', choices: pending.finalChoices || {}
    }, 1);
  } catch (error) {
    clearPendingMatch(pending.id);
    if (insertedDuelId) pool.execute('UPDATE duels SET status=\'abandoned\', finished_at=UTC_TIMESTAMP() WHERE id=?', [insertedDuelId]).catch(() => {});
    for (const entry of pending.players) {
      const playerSocket = io.sockets.sockets.get(entry.socketId);
      if (playerSocket) playerSocket.emit('match:error', { message: error.message || 'Não foi possível iniciar o duelo.' });
    }
  }
}

async function handleJankenChoice(io, socket, payload = {}, callback = () => {}) {
  const matchId = String(payload.matchId || '');
  const pending = pendingMatches.get(matchId);
  const userId = Number(socket.data.userId);
  const entry = pending?.players.find(candidate => Number(candidate.userId) === userId);
  if (!pending || !entry || entry.socketId !== socket.id || playerToPendingMatch.get(userId) !== matchId) {
    return callback({ ok: false, error: 'Esta escolha não pertence à sua disputa atual.' });
  }
  if (pending.status !== 'choosing') return callback({ ok: false, error: 'A escolha já foi fechada. Aguarde o duelo iniciar.' });
  if (payload.round != null && Number(payload.round) !== pending.round) return callback({ ok: false, error: 'Esta escolha pertence a uma rodada anterior.' });
  const choice = String(payload.choice || '');
  if (!isJankenChoice(choice)) return callback({ ok: false, error: 'Escolha pedra, papel ou tesoura.' });
  if (pending.choices[userId]) return callback({ ok: false, error: 'Sua escolha já foi registrada. Aguarde o adversário.' });

  if (Date.now() >= pending.deadlineAt) {
    await expireJankenRound(io, pending);
    return callback({ ok: false, error: `Os ${JANKEN_CHOICE_DURATION_MS / 1000} segundos da rodada terminaram; a escolha foi registrada automaticamente.` });
  }
  pending.choices[userId] = choice;
  callback({ ok: true, waiting: true });
  broadcastJankenStatus(io, pending);
  if (pending.players.some(candidate => !pending.choices[candidate.userId])) return;
  await settleJankenRound(io, pending);
}

async function settleJankenRound(io, pending, autoSelectedUserIds = []) {
  if (pendingMatches.get(pending.id) !== pending || pending.status !== 'choosing'
    || pending.players.some(candidate => !pending.choices[candidate.userId])) return;
  if (pending.timer) clearTimeout(pending.timer);
  pending.timer = null;
  const [first, second] = pending.players;
  const firstChoice = pending.choices[first.userId];
  const secondChoice = pending.choices[second.userId];
  const result = resolveJanken(firstChoice, secondChoice);
  const revealedChoices = { [first.userId]: firstChoice, [second.userId]: secondChoice };
  if (result === 0) {
    pending.round += 1;
    pending.choices = {};
    startJankenRoundClock(io, pending);
    for (const player of pending.players) {
      const playerSocket = io.sockets.sockets.get(player.socketId);
      if (playerSocket) playerSocket.emit('duel:janken:result', {
        matchId: pending.id, tie: true, choices: revealedChoices, round: pending.round - 1,
        deadlineAt: pending.deadlineAt, serverNow: Date.now(), autoSelectedUserIds,
        message: autoSelectedUserIds.length ? 'Tempo encerrado: escolha automática aplicada. Empate! Escolham novamente.' : 'Empate! Escolham novamente.'
      });
    }
    broadcastJankenStatus(io, pending);
    return;
  }

  const winner = result === 1 ? first : second;
  pending.status = 'deciding';
  pending.jankenWinnerId = Number(winner.userId);
  pending.finalChoices = revealedChoices;
  startJankenTurnDecisionClock(io, pending);
  for (const player of pending.players) {
    const playerSocket = io.sockets.sockets.get(player.socketId);
    if (playerSocket) playerSocket.emit('duel:janken:result', {
      matchId: pending.id, tie: false, choices: revealedChoices, autoSelectedUserIds,
      winnerId: winner.userId, deadlineAt: pending.deadlineAt, serverNow: Date.now(),
      message: `${autoSelectedUserIds.length ? 'Tempo encerrado: escolha automática aplicada. ' : ''}${winner.username} venceu o jokenpô! Agora escolhe quem vai começar.`
    });
  }
  if(pending.ai?.userId===pending.jankenWinnerId){
    const timer=setTimeout(()=>{if(pendingMatches.get(pending.id)===pending&&pending.status==='deciding')void completeJankenTurnDecision(io,pending,'first').catch(()=>cancelPendingMatch(io,pending.id,null));},900);timer.unref?.();
  }
}

async function persistDuelResult(game, duelId, io = null) {
  if (!game || game.status !== 'finished') return;
  if(game.ai){
    if(game.ranked){
      const humanId=game.playerOrder.find(id=>Number(id)!==Number(game.ai.userId));
      const result=await require('../services/ranked-bot.service').finish(game.ai.receiptId,humanId,game.winCondition==='ENGINE_ABORT'||game.winnerId==null?null:Number(game.winnerId)===Number(humanId),duelId);
      if(result){game.resultRewards={[humanId]:result};game.ratingChanges={[humanId]:result.ratingChange};game.ratingAfter={[humanId]:result.ratingAfter};}
      return;
    }
    // No economy, ranked points, missions, clan or SQL writes for training.
    if(!game.aiResultRecorded){game.aiResultRecorded=true;game.log.push({message:'Duelo de treino contra IA: sem premiação ou pontuação.'});}
    return;
  }
  if (game.winCondition === 'ENGINE_ABORT') {
    await pool.execute("UPDATE duels SET status='abandoned', finished_at=UTC_TIMESTAMP() WHERE id=?",[duelId]);
    if(game.tournamentMatchId) await resetTournamentMatchToReady(game.tournamentMatchId);
    return;
  }
  if (game.winnerId == null) {
    await pool.execute('UPDATE duels SET status=\'finished\', winner_id=NULL, finished_at=UTC_TIMESTAMP() WHERE id=?', [duelId]);
    return;
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // Serializa o fechamento do ranking e a confirmação de partidas ranqueadas:
    // não permitir premiação/reset enquanto o resultado ainda está em transação.
    if(game.ranked||game.tournamentMatchId)await connection.execute('SELECT active_season_id FROM competitive_season_control WHERE id=1 FOR UPDATE');
    const [duelRows] = await connection.execute(
      'SELECT player1_id, player2_id, ranked, result_applied, tournament_match_id FROM duels WHERE id=? FOR UPDATE', [duelId]
    );
    const duel = duelRows[0];
    if (!duel) throw new Error('Duelo não encontrado para registrar resultado.');
    if (Number(duel.result_applied)) {
      await connection.commit();
      return;
    }

    const p1 = Number(duel.player1_id), p2 = Number(duel.player2_id);
    const winnerId = Number(game.winnerId);
    if (![p1, p2].includes(winnerId)) throw new Error('O vencedor informado não participa deste duelo.');
    const ranked = Boolean(Number(duel.ranked));
    const [users] = await connection.execute(
      'SELECT id, rating, coins, tournament_chips FROM users WHERE id IN (?, ?) ORDER BY id FOR UPDATE', [p1, p2]
    );
    if (users.length !== 2) throw new Error('Não foi possível carregar os dois perfis para recompensar o duelo.');
    const usersById = Object.fromEntries(users.map(user => [Number(user.id), user]));
    const r1 = Number(usersById[p1].rating ?? 0), r2 = Number(usersById[p2].rating ?? 0);
    // Partidas ranqueadas usam progressão fixa: +30 para vitória e -20 para derrota.
    // Sem Elo dinâmico; o piso zero limita somente a perda efetiva.
    const expectedRatings = {
      [p1]: ranked ? applyScoreDelta(r1, rankedPointsForMatch(winnerId === p1)) : r1,
      [p2]: ranked ? applyScoreDelta(r2, rankedPointsForMatch(winnerId === p2)) : r2
    };
    const coinChanges = {
      [p1]: coinsForMatch(ranked, winnerId === p1),
      [p2]: coinsForMatch(ranked, winnerId === p2)
    };
    // Chips de torneio não são concedidos por resultado de duelo. Só o pódio
    // oficial de um torneio credita essa moeda, na transação de premiação.
    const tournamentChipChanges = { [p1]: 0, [p2]: 0 };

    for (const userId of [p1, p2]) {
      await connection.execute('UPDATE users SET rating=?, coins=coins+?, tournament_chips=tournament_chips+? WHERE id=?',
        [expectedRatings[userId], coinChanges[userId], tournamentChipChanges[userId], userId]);
    }
    if (ranked && !duel.tournament_match_id) {
      for (const userId of [p1,p2]) await require('../services/referrals.service').credit(connection,{referredId:userId,type:'ranked_pvp',sourceId:duelId,base:coinChanges[userId]});
    }
    let completedTournamentId = null;
    if (duel.tournament_match_id) {
      completedTournamentId = await applyTournamentMatchResult(connection, {
        tournamentMatchId: Number(duel.tournament_match_id), duelId: Number(duelId), winnerId
      });
    }
    const [updatedUsers] = await connection.execute(
      'SELECT id, rating, coins, tournament_chips FROM users WHERE id IN (?, ?) ORDER BY id', [p1, p2]
    );
    const updatedById = Object.fromEntries(updatedUsers.map(user => [Number(user.id), user]));
    const actualRatings = Object.fromEntries([p1, p2].map(userId => [userId, Number(updatedById[userId].rating)]));
    const balances = Object.fromEntries([p1, p2].map(userId => [userId, Number(updatedById[userId].coins)]));
    const tournamentChipBalances = Object.fromEntries([p1, p2].map(userId => [userId, Number(updatedById[userId].tournament_chips || 0)]));
    const actualChanges = Object.fromEntries([p1, p2].map(userId => [userId, actualRatings[userId] - (userId === p1 ? r1 : r2)]));

    // Contribuições para o clan são bônus criados pelo sistema: nunca descontam do jogador.
    const [clanMemberships] = await connection.execute(
      'SELECT clan_id,user_id FROM clan_members WHERE user_id IN (?, ?)', [p1, p2]
    );
    const clanByUser = Object.fromEntries(clanMemberships.map(row => [Number(row.user_id), Number(row.clan_id)]));
    for (const userId of [p1, p2]) {
      const clanId = clanByUser[userId];
      if (!clanId) continue;
      if (ranked) {
        const contribution = Math.floor(Math.max(0, coinChanges[userId]) * 0.10);
        // O piso é individual. A contribuição competitiva do clã mantém a regra anterior.
        const clanRatingDelta = rankedPointsForMatch(winnerId === userId);
        await connection.execute('UPDATE clans SET rating_points=rating_points+? WHERE id=?', [clanRatingDelta, clanId]);
        await connection.execute('UPDATE clan_members SET earned_points=earned_points+? WHERE clan_id=? AND user_id=?',
          [clanRatingDelta, clanId, userId]);
        // Progressão coletiva 0.16.147: XP é não-negativo e vinculado ao resultado real.
        // Mantida na mesma transação do resultado para evitar premiação duplicada.
        const clanXp = winnerId === userId ? 35 : 15;
        await connection.execute('UPDATE clans SET experience=experience+? WHERE id=?',[clanXp,clanId]);
        await connection.execute(`INSERT IGNORE INTO clan_activities (clan_id,actor_user_id,duel_id,event_type,description)
          VALUES (?,?,?,?,?)`,[clanId,userId,Number(duelId),winnerId===userId?'ranked_win':'ranked_loss',
          `${game.players[userId].username} ${winnerId===userId?'venceu':'disputou'} duelo ranqueado #${duelId} (+${clanXp} XP)`]);
        if (contribution > 0) {
          await connection.execute('UPDATE clans SET coins_vault=coins_vault+? WHERE id=?', [contribution, clanId]);
          await connection.execute(`INSERT INTO clan_vault_transactions (clan_id,actor_user_id,currency,amount,transaction_type,note)
            VALUES (?,?,'coins',?,'ranked_contribution',?)`, [clanId, userId, contribution, `10% de moedas bônus do duelo ranqueado #${duelId}`]);
        }
      }
    }

    // Guerra de Clãs: cada vitória ranqueada durante uma guerra aceita vale 1 ponto.
    // O índice único (war_id,duel_id) impede pontuar a mesma partida novamente.
    if (ranked && clanByUser[winnerId]) {
      const winningClanId = clanByUser[winnerId];
      const [activeWars] = await connection.execute(`SELECT id,challenger_clan_id,defender_clan_id FROM clan_wars
        WHERE status='active' AND starts_at<=NOW() AND ends_at>NOW()
        AND (challenger_clan_id=? OR defender_clan_id=?) FOR UPDATE`,[winningClanId,winningClanId]);
      for (const war of activeWars) {
        const [logged] = await connection.execute(`INSERT IGNORE INTO clan_war_results (war_id,duel_id,winner_user_id,winner_clan_id)
          VALUES (?,?,?,?)`,[war.id,Number(duelId),winnerId,winningClanId]);
        if (logged.affectedRows) {
          const field=Number(war.challenger_clan_id)===winningClanId?'challenger_score':'defender_score';
          await connection.execute(`UPDATE clan_wars SET ${field}=${field}+1 WHERE id=?`,[war.id]);
        }
      }
    }

    for (const userId of [p1, p2]) {
      const won = userId === winnerId;
      const details = JSON.stringify({
        duelId: Number(duelId), ranked, outcome: won ? 'win' : 'loss',
        ratingBefore: userId === p1 ? r1 : r2,
        ratingAfter: actualRatings[userId], ratingChange: actualChanges[userId],
        coinsEarned: coinChanges[userId], tournamentChipsEarned: tournamentChipChanges[userId]
      });
      await connection.execute(
        `INSERT INTO user_economy_log (user_id, action_type, coin_delta, tournament_chip_delta, quantity, details)
         VALUES (?, 'duel_reward', ?, ?, 0, ?)`, [userId, coinChanges[userId], tournamentChipChanges[userId], details]
      );
    }

    await connection.execute(`UPDATE duels SET status='finished', winner_id=?, finished_at=UTC_TIMESTAMP(), result_applied=TRUE,
      rating_before_p1=?, rating_before_p2=?, rating_change_p1=?, rating_change_p2=? WHERE id=?`,
      [winnerId, r1, r2, actualChanges[p1], actualChanges[p2], duelId]);
    await connection.commit();
    if (completedTournamentId) broadcastTournamentUpdate(completedTournamentId);

    game.ratingChanges = actualChanges;
    game.ratingAfter = actualRatings;
    game.resultRewards = {
      [p1]: {
        duelId: Number(duelId), applied: true, ranked, outcome: winnerId === p1 ? 'win' : 'loss',
        coinsEarned: coinChanges[p1], coinsBalance: balances[p1], tournamentChipsEarned: tournamentChipChanges[p1], tournamentChipsBalance: tournamentChipBalances[p1], ratingBefore: r1,
        ratingAfter: actualRatings[p1], ratingChange: actualChanges[p1],
        patentBefore: patentForRating(r1), patentAfter: patentForRating(actualRatings[p1])
      },
      [p2]: {
        duelId: Number(duelId), applied: true, ranked, outcome: winnerId === p2 ? 'win' : 'loss',
        coinsEarned: coinChanges[p2], coinsBalance: balances[p2], tournamentChipsEarned: tournamentChipChanges[p2], tournamentChipsBalance: tournamentChipBalances[p2], ratingBefore: r2,
        ratingAfter: actualRatings[p2], ratingChange: actualChanges[p2],
        patentBefore: patentForRating(r2), patentAfter: patentForRating(actualRatings[p2])
      }
    };
    const ratingSummary = ranked
      ? `Pontos de ranking: ${game.players[p1].username} ${actualChanges[p1] >= 0 ? '+' : ''}${actualChanges[p1]}; ${game.players[p2].username} ${actualChanges[p2] >= 0 ? '+' : ''}${actualChanges[p2]}. `
      : 'Partida casual: pontos de ranking não alterados. ';
    game.log.push({ message: `Resultado registrado. ${ratingSummary}Moedas da partida concedidas uma única vez; Chips de Torneio são exclusivos do pódio dos torneios.` });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}

function findConnectedSocketForUser(io, userId) {
  const numericId = Number(userId);
  for (const candidate of io.sockets.sockets.values()) {
    if (Number(candidate.data?.userId) === numericId && candidate.connected) return candidate;
  }
  return null;
}

function findAvailableSocketForUser(io, userId) {
  const numericId = Number(userId);
  if (playerToDuel.has(numericId) || playerToPendingMatch.has(numericId) || queue.some(entry => Number(entry.userId) === numericId)) return null;
  return findConnectedSocketForUser(io, numericId);
}

async function launchTournamentMatch(io, match) {
  const p1 = Number(match.player1_id), p2 = Number(match.player2_id);
  const onlineIds = [findConnectedSocketForUser(io, p1) ? p1 : null, findConnectedSocketForUser(io, p2) ? p2 : null].filter(value => value != null);
  const socket1 = findAvailableSocketForUser(io, p1), socket2 = findAvailableSocketForUser(io, p2);
  const availableIds = [socket1 ? p1 : null, socket2 ? p2 : null].filter(value => value != null);
  if (!socket1 || !socket2) return { ok: false, availableIds, onlineIds, retryable: true };
  const result = await prepareMatch(io, {
    userId: p1, socketId: socket1.id, deckId: Number(match.player1_deck_id), ranked: false,
    tournamentId: Number(match.tournament_id), tournamentMatchId: Number(match.id), queuedAt: Date.now()
  }, {
    userId: p2, socketId: socket2.id, deckId: Number(match.player2_deck_id), ranked: false,
    tournamentId: Number(match.tournament_id), tournamentMatchId: Number(match.id), queuedAt: Date.now()
  });
  return result?.ok ? { ok: true, availableIds, onlineIds } : { ok: false, availableIds, onlineIds, permanentError: Boolean(result?.permanentError), error: result?.error };
}

// Reanexa o jokenpô ainda dentro do prazo da rodada. Nunca revela a escolha do adversário.
function resumePendingJanken(io, socket, callback = () => {}) {
  const userId = Number(socket.data.userId);
  const pendingId = playerToPendingMatch.get(userId);
  const pending = pendingMatches.get(pendingId);
  const entry = pending?.players.find(candidate => Number(candidate.userId) === userId);
  if (!entry || !['choosing', 'deciding', 'resolved'].includes(pending.status)) return false;
  const oldId = entry.socketId;
  entry.socketId = socket.id;
  if (oldId && oldId !== socket.id) {
    const oldSocket = io.sockets.sockets.get(oldId);
    if (oldSocket && oldSocket.connected !== false) oldSocket.emit('duel:session-moved', { duelId: null, pendingMatch: true });
  }
  const opponent = pending.players.find(candidate => Number(candidate.userId) !== userId);
  socket.emit('match:ready', {
    matchId: pending.id, tournamentMatchId: pending.tournamentMatchId || null,
    deadlineAt: pending.deadlineAt, serverNow: Date.now(), round: pending.round, resumed: true,
    myChoiceSubmitted: Boolean(pending.choices[userId]),
    opponentReady: Boolean(opponent && pending.choices[opponent.userId]),
    result: pending.jankenWinnerId ? {
      tie: false, choices: pending.finalChoices, winnerId: pending.jankenWinnerId,
      message: 'Jokenpô concluído. Aguardando definição da ordem do duelo.' } : null,
    turnChoice: pending.winnerTurnChoice ? { winnerTurnChoice: pending.winnerTurnChoice,
      firstPlayerId: pending.firstPlayerId,
      firstPlayerName: pending.players.find(p => Number(p.userId) === Number(pending.firstPlayerId))?.username } : null,
    me: publicJankenPlayer(entry), opponent: publicJankenPlayer(opponent)
  });
  callback({ok:true,pendingJanken:true,matchId:pending.id,round:pending.round});
  return true;
}

function resumeActiveDuel(io, socket, duelId, callback = () => {}) {
  const userId = Number(socket.data.userId);
  const game = Number.isSafeInteger(duelId) && duelId > 0 ? games.get(duelId) : null;
  const player = game?.ai?.userId===userId?null:game?.players?.[userId];
  if (game?.status === 'finished' && player) {
    socket.emit('duel:ended', publicDuelView(game, userId));
    return callback({ ok: true, duelId, finished: true });
  }
  if (!game || game.status !== 'active' || !player || Number(playerToDuel.get(userId)) !== duelId) {
    return callback({ ok: false, error: 'Este duelo não está ativo ou sua conta não participa dele.' });
  }
  // Mesmo com prazo recém-expirado, vincular a nova guia. O servidor
  // decidirá timeout/autopasse em ordem; não apagar o duelo no cliente.
  if (clockExpired(game)) {
    void queueDuelWork(game.duelId, () => expireDuelClock(io, game))
      .catch(error => console.error('Erro ao verificar relógio na reconexão:', error));
  }
  const previousSocketId = player.socketId;
  player.socketId = socket.id;
  socket.data.duelId = duelId;
  if (previousSocketId && previousSocketId !== socket.id) {
    const previousSocket = io.sockets.sockets.get(previousSocketId);
    if (previousSocket) previousSocket.emit('duel:session-moved', { duelId });
  }
  const opponent = game.playerOrder.map(id => game.players[id]).find(candidate => Number(candidate.id) !== userId);
  socket.emit('duel:started', { state: publicDuelView(game, userId), opponent: opponent?.username || 'outro duelista', resumed: true });
  callback({ ok: true, duelId });
}

// Prepare without removing the human from the queue: a real opponent or a
// cancellation can win the race while SQL/catalog validation is in progress.
const rankedBot = require('../game/ranked-bot-policy');
function offerRankedBot(io,entry,config,now=Date.now()){
 const available=rankedBot.canOffer(entry,config,now)&&aiCount()<config.maxMatches&&!aiPreparing.has(entry.userId)&&(!entry.aiRetryAt||entry.aiRetryAt<=now);
 if(entry.ranked&&entry.botOffer!==available){entry.botOffer=available;io.sockets.sockets.get(entry.socketId)?.emit('match:bot-offer',{available});}
 return available;
}
async function prepareBotMatch(io,entry,requested=false){
 if(aiPreparing.has(entry.userId)||aiCount()>=botConfig().maxMatches)return false;
 if(entry.ranked&&(!requested||!rankedBot.canOffer(entry,botConfig(),Date.now())))return false;
 aiPreparing.add(entry.userId);
 try{
  const config=botConfig();const available=config.bots.filter(b=>b.enabled);if(!config.enabled||!available.length)return;const profile=available[botRotation++%available.length];
  if(entry.ranked)await require('../services/competitive-seasons-016141.service').checkRankedAvailability();
  const {readIndex,playable}=require('../../engine/ocgcore/catalog');
  const deck=await loadDeckForDuel(entry.userId,entry.deckId);
  const [rows]=await pool.execute("SELECT id,name,card_type,frame_type,description,atk,def,level_value,image_url,attribute_value,race FROM cards WHERE is_in_game=TRUE AND first_tcg_date<='2002-12-31'");
  const botDeck=require('../game/casual-ai').configuredDeck(profile,rows,readIndex(),playable);
  const [[user]]=await pool.execute('SELECT id,username,avatar_url,rating FROM users WHERE id=?',[entry.userId]);
  if(!user)throw Error('Perfil indisponível.');
  let deckboxKey=null;
  try{const [[box]]=await pool.execute('SELECT deckbox_key FROM game_deck_cosmetic_equipment WHERE user_id=? AND deck_id=?',[entry.userId,entry.deckId]);deckboxKey=box?.deckbox_key||null;}catch{}
  const socket=io.sockets.sockets.get(entry.socketId),at=queue.indexOf(entry);
  if(at<0||!socket||socket.connected===false||Number(socket.data?.userId)!==Number(entry.userId)||playerToDuel.has(entry.userId)||playerToPendingMatch.has(entry.userId)||!aiEnabled()||botConfig().revision!==config.revision|| (entry.ranked&&!rankedBot.canOffer(entry,botConfig(),Date.now())))return false;
  // Preserve the original human-vs-human priority even after async validation.
  if(require('../game/ranked-matchmaking').pickOpponent(queue,entry,Date.now())>=0)return;
  const botId=nextVirtualId();
  const human={...entry,username:user.username,avatarUrl:user.avatar_url||null,rating:Number(user.rating?? 0),loadedDeck:deck,deckboxKey};
  const bot={userId:botId,username:`IA • ${profile.name}`,avatarUrl:null,rating:1000,loadedDeck:botDeck,deckboxKey:null,ranked:false,socketId:null};
  const pending={id:randomUUID(),status:'choosing',players:[human,bot],ranked:!!entry.ranked,tournamentMatchId:null,tournamentId:null,ratingBefore:{[human.userId]:human.rating,[botId]:1000},choices:{},round:1,ai:{userId:botId,profileId:profile.id,difficulty:profile.difficulty}};
  queue.splice(at,1);pendingMatches.set(pending.id,pending);playerToPendingMatch.set(human.userId,pending.id);
  startJankenRoundClock(io,pending);
  socket.emit('match:ready',{matchId:pending.id,tournamentMatchId:null,deadlineAt:pending.deadlineAt,serverNow:Date.now(),me:publicJankenPlayer(human),opponent:publicJankenPlayer(bot)});
  broadcastJankenStatus(io,pending);
  return true;
 }catch(error){
  // Fail closed: keep waiting for a human, with backoff; no broken duel created.
  entry.aiRetryAt=Date.now()+30000;
  console.warn('[casual-ai] Não foi possível preparar o duelo:',error.message);
  return false;
 }finally{aiPreparing.delete(entry.userId);}
}
async function startBotMatch(io,pending,first,second){
 const human=pending.players.find(p=>p.userId!==pending.ai.userId);
 const connected=()=>{const s=io.sockets.sockets.get(human.socketId);return s&&s.connected!==false&&Number(s.data?.userId)===Number(human.userId);};
 if(!connected()){
  pending.startRetrySince ||= Date.now();
  if(Date.now()-pending.startRetrySince<8000){const t=setTimeout(()=>{if(pendingMatches.get(pending.id)===pending)void startBotMatch(io,pending,first,second);},600);t.unref?.();return;}
  cancelPendingMatch(io,pending.id,null);return;
 }
 if(pending.aiStarting)return;pending.aiStarting=true;
 let game, rankedReceipt;
 try{
  human.loadedDeck=await loadDeckForDuel(human.userId,human.deckId);
  let appearances={};try{appearances=await require('../game/cosmetics.appearance').getPublicEquipment([human.userId]);}catch{}
  const [eligible]=await pool.execute('SELECT id FROM cards WHERE is_in_game=TRUE');
  // Revalidate both decks against the live catalog/banlist before starting.
  const allowed=new Set(eligible.map(r=>Number(r.id)));
  for(const entry of [first,second]){const totals=new Map(),names=new Map();for(const card of [...entry.loadedDeck.cards,...entry.loadedDeck.extra]){if(!allowed.has(card.id))throw Error('Catálogo alterado; procure outra partida.');totals.set(card.id,(totals.get(card.id)||0)+1);names.set(card.id,card.name);}if(!validateDeckCardLimits(totals,names).ok)throw Error('Banlist alterada; procure outra partida.');}
  if(pendingMatches.get(pending.id)!==pending||!connected())throw Error('Busca cancelada ou desconectada.');
  const identity=e=>({id:e.userId,username:e.username,avatarUrl:e.avatarUrl,cosmetics:{...(appearances[e.userId]||{}),deckbox_key:e.deckboxKey||null}});
  game=createGame({duelId:nextVirtualId(),user1:identity(first),user2:identity(second),deck1:first.loadedDeck.cards,deck2:second.loadedDeck.cards,extraDeck1:first.loadedDeck.extra,extraDeck2:second.loadedDeck.extra,ranked:pending.ranked,allowedCardIds:[...allowed],ratingBefore:pending.ratingBefore});
  game.ai=pending.ai;game.monitorStartedAt=Date.now();game.players[human.userId].socketId=human.socketId;
  if(pending.ranked){
   rankedReceipt=await require('../services/ranked-bot.service').start({id:pending.id,userId:human.userId,botName:pending.players.find(p=>p.userId===pending.ai.userId).username});
   game.ai.receiptId=pending.id;
   if(pendingMatches.get(pending.id)!==pending||!connected())throw Error('Busca cancelada ou desconectada.');
  }
  game.log.push({message:pending.ranked?'Ranqueada contra IA: vitória +10 pontos e 200 ouro; derrota -20 pontos e 100 ouro.':'Treino casual contra MetaDuel IA. Sem ouro, pontos, missões ou histórico competitivo.'});
  clearPendingMatch(pending.id);games.set(game.duelId,game);playerToDuel.set(human.userId,game.duelId);
  syncDuelClock(game);
  const socket=io.sockets.sockets.get(human.socketId);socket.data.duelId=game.duelId;
  socket.emit('duel:started',{state:publicDuelView(game,human.userId),opponent:pending.players.find(p=>p.userId===pending.ai.userId).username,firstPlayer:first.username,firstPlayerId:first.userId,startedByJanken:true});
  if(game.status==='finished')await finalizeTimedDuel(io,game);
  emitGame(io,game);
 }catch(error){
  if(rankedReceipt)await require('../services/ranked-bot.service').abandon(pending.id).catch(e=>console.error('[ranked-bot] rollback:',e.message));
  if(game){closeGame(game);games.delete(game.duelId);playerToDuel.delete(human.userId);}
  clearPendingMatch(pending.id);io.sockets.sockets.get(human.socketId)?.emit('match:cancelled',{message:'Não foi possível iniciar o treino contra IA. Busque novamente.'});
  console.warn('[casual-ai] Falha na criação:',error.message);
 }
}
function scheduleBotDecision(io,game){
 const id=game.duelId,old=aiTimers.get(id);if(old){clearTimeout(old);aiTimers.delete(id);}
 if(game.status==='finished'){
  if(game.ranked&&game.resultPersistenceError){
   // A transient DB error must not turn a final result into a second payment.
   // Retry with the same immutable receipt, even if the player closes the arena.
   const retry=setTimeout(()=>{aiTimers.delete(id);void queueDuelWork(id,async()=>{
    if(games.get(id)!==game)return;
    try{await persistDuelResult(game,id,io);game.resultPersistenceError=false;}catch(e){console.error('[ranked-bot] Resultado pendente:',e.message);}
    scheduleBotDecision(io,game);
   }).catch(e=>console.error('[ranked-bot] Retry:',e.message));},5000);
   retry.unref?.();aiTimers.set(id,retry);return;
  }
  // Free native state only after the final view was sent; retain result briefly.
  if(!game.aiCleanup){game.aiCleanup=true;const t=setTimeout(()=>{if(games.get(id)===game){closeGame(game);games.delete(id);}},300000);t.unref?.();}
  return;
 }
 if(game.waitingPlayerId!==game.ai.userId)return;
 const revision=currentDuelRevision(game);
 const delay=require('../game/classic-tactics').timingDelay(viewFor(game,game.ai.userId),game.aiContext);
 const timer=setTimeout(()=>{aiTimers.delete(id);void queueDuelWork(id,async()=>{
  if(games.get(id)!==game||game.status!=='active'||game.waitingPlayerId!==game.ai.userId||revision!==currentDuelRevision(game))return;
  if(clockExpired(game)){await expireDuelClock(io,game);return;}
  const actor=game.ai.userId,view=viewFor(game,actor);
  if(game.aiContext?.turn===view.turn)view.aiContext=game.aiContext;
  const response=await require('../game/casual-ai-worker').decide(view,game.ai.difficulty);
  if(games.get(id)!==game||game.status!=='active'||game.waitingPlayerId!==actor||revision!==currentDuelRevision(game))return;
  if(clockExpired(game)){await expireDuelClock(io,game);return;}
  const result=response?applyAction(game,actor,{type:'OCG_RESPONSE',ocgRevision:view.ocgRevision,response}):{ok:false};
  if(result.ok)game.aiContext=require('../game/casual-ai').remember(view,response,game.aiContext);
  if(!result.ok){
   // Never force a fabricated response or concede a reward on bot failure.
   closeGame(game);game.status='finished';game.winCondition='ENGINE_ABORT';game.winnerId=null;game.finishReason='Treino interrompido por decisão indisponível da IA. Sem premiação.';game.waitingPlayerId=null;
   console.warn('[casual-ai] Decisão indisponível:',view.ocgPrompt?.kind||'unknown');
  }
  advanceDuelRevision(game);
  const events=result.ok?visualEventsFor(game,result.ocgEvents||[],actor):[];
  if(game.status==='finished')await finalizeTimedDuel(io,game);
  emitGame(io,game);
  for(const event of events)for(const uid of game.playerOrder){const sock=io.sockets.sockets.get(game.players[uid].socketId);if(sock)sock.emit('duel:visual-event',{duelId:id,...event});}
 }).catch(error=>{console.error('[casual-ai] Erro na decisão:',error.message);if(game.status==='active'&&games.get(id)===game){closeGame(game);game.status='finished';game.winCondition='ENGINE_ABORT';game.winnerId=null;game.finishReason='Treino interrompido. Sem premiação.';game.waitingPlayerId=null;void finalizeTimedDuel(io,game).then(()=>emitGame(io,game));}});},delay);
 timer.unref?.();aiTimers.set(id,timer);
}

// Reavalia filas para expansão progressiva por patente, a cada segundo.
// Matchmaking apenas em memória, como a fila original; sem mexer em torneios.
async function drainWaitingQueue(io){
 const {pickWaitingPair}=require('../game/ranked-matchmaking');
 for(let i=queue.length-1;i>=0;i--){
  const entry=queue[i];const socket=io.sockets.sockets.get(entry.socketId);
  if(!socket||socket.connected===false||Number(socket.data?.userId)!==Number(entry.userId))queue.splice(i,1);
 }
 let pair;
 while((pair=pickWaitingPair(queue,Date.now()))){
  const second=queue.splice(pair.j,1)[0];
  const first=queue.splice(pair.i,1)[0];
  const s1=io.sockets.sockets.get(first.socketId),s2=io.sockets.sockets.get(second.socketId);
  if(!s1||!s2||s1.connected===false||s2.connected===false)continue;
  try{await prepareMatch(io,first,second)}catch(error){
   for(const sock of [s1,s2])sock.emit('match:error',{message:error.message||'Não foi possível iniciar o duelo.'});
  }
 }
 for(const entry of queue)if(entry.ranked)offerRankedBot(io,entry,botConfig());
 if(aiEnabled()){
   const casualAI=require('../game/casual-ai');
   const now=Date.now(),config=botConfig();
   for(const entry of [...queue]){
     if(aiCount()>=config.maxMatches)break;
     if(casualAI.eligibleWait(entry,now,config.waitSeconds*1000)&&(!entry.aiRetryAt||entry.aiRetryAt<=now)&&!aiPreparing.has(entry.userId))void prepareBotMatch(io,entry);
   }
 }
}
function registerDuelSocketHandlers(io) {
  // Harnesses antigos que simulam sockets sem timers mantêm compatibilidade.
  const matchmakingTimer=typeof setInterval==='function'
    ? setInterval(()=>{void drainWaitingQueue(io).catch(e=>console.error('Falha na busca ranqueada:',e.message))},1000) : null;
  matchmakingTimer?.unref?.();
  // Atualização imediata de equipamento, inclusive em duelos em andamento.
  // Cada cliente recebe somente as chaves públicas, nunca o inventário ou saldos.
  presenceIo = io;
  io.publishCosmeticEquipment = (userId, equipment) => {
    const id = Number(userId);
    const safe = require('../game/cosmetics.appearance').publicEquipment(equipment);
    for (const game of games.values()) {
      if (!game.players[id]) continue;
      game.players[id].cosmetics = safe;
      for (const playerId of game.playerOrder) {
        const sock = io.sockets.sockets.get(game.players[playerId]?.socketId);
        if (sock) sock.emit(game.status === 'finished' ? 'duel:ended' : 'duel:state', publicDuelView(game, playerId));
      }
    }
    io.emit('cosmetics:appearance-updated', {userId:id, equipped:safe});
  };
  io.use(async (socket, next) => {
    try {
      const token = socketSessionToken(socket.handshake);
      if (!token) return next(new Error('Faça login antes de conectar ao duelo.'));
      const claims = verifyToken(token);
      if (!await require('../services/password-security.service').isSessionCurrent(claims)) return next(new Error('Senha alterada. Entre novamente.'));
      socket.data.userId = Number(claims.sub);
      socket.data.username = claims.username;
      socket.data.authClaims = claims;
      if (!Number.isSafeInteger(socket.data.userId) || socket.data.userId<=0 || socket.data.userId>=AI_ID_BASE) return next(new Error('Token de usuário inválido.'));
      return next();
    } catch (_error) { return next(new Error('Sessão inválida. Entre novamente.')); }
  });

  io.on('connection', socket => {
    // Revalida antes de CADA evento do cliente: sockets já abertos não contornam a troca da senha.
    if (typeof socket.use === 'function') socket.use(async (_packet, next) => {
      try {
        if (await require('../services/password-security.service').isSessionCurrent(socket.data.authClaims)) return next();
        socket.disconnect(true);
        return next(new Error('Sua senha foi alterada. Entre novamente.'));
      } catch (error) { socket.disconnect(true); return next(error); }
    });
    socket.join('tournaments:public');
    socket.emit('system:ready', { username: socket.data.username });
    socket.emit('duel:presence', duelPresenceFor(socket.data.userId));

    socket.on('duel:presence:get', (_payload = {}, callback = () => {}) => {
      if (typeof callback === 'function') callback(duelPresenceFor(socket.data.userId));
    });

    socket.on('chat:challenge:send', async (payload = {}, callback = () => {}) => {
      const reply = typeof callback === 'function' ? callback : () => {};
      const fromUserId = Number(socket.data.userId);
      const toUserId = Number(payload.userId);
      const deckId = Number(payload.deckId);
      if (!Number.isSafeInteger(toUserId) || toUserId <= 0 || toUserId === fromUserId)
        return reply({ok:false,error:'Selecione outro duelista.'});
      if (!Number.isSafeInteger(deckId) || deckId <= 0) return reply({ok:false,error:'Escolha um deck para desafiar.'});
      if (socialDuelPreparing.has(fromUserId) || playerToDuel.has(fromUserId) || playerToPendingMatch.has(fromUserId) || queue.some(p => p.userId === fromUserId))
        return reply({ok:false,error:'Encerre sua busca ou duelo antes de desafiar.'});
      const targets = [...io.sockets.sockets.values()].filter(s => s.connected !== false && Number(s.data?.userId) === toUserId);
      if (!targets.length) return reply({ok:false,error:'O jogador não está mais online.'});
      if (socialDuelPreparing.has(toUserId) || playerToDuel.has(toUserId) || playerToPendingMatch.has(toUserId) || queue.some(p => p.userId === toUserId))
        return reply({ok:false,error:'O jogador já está em um duelo ou na fila.'});
      if ([...socialDuelInvites.values()].some(i => i.fromUserId === fromUserId && i.expiresAt > Date.now()))
        return reply({ok:false,error:'Você já tem um desafio pendente.'});
      if (socialDuelPreparing.has(fromUserId))return reply({ok:false,error:'Já existe um desafio sendo preparado.'});
      socialDuelPreparing.add(fromUserId);
      try {
        await loadDeckForDuel(fromUserId, deckId);
        if (playerToDuel.has(fromUserId) || playerToPendingMatch.has(fromUserId) || queue.some(p=>p.userId===fromUserId) ||
          playerToDuel.has(toUserId) || playerToPendingMatch.has(toUserId) || queue.some(p=>p.userId===toUserId))
          return reply({ok:false,error:'Um dos duelistas já está ocupado.'});
        if (socket.connected === false || !targets.some(s => s.connected !== false))return reply({ok:false,error:'Jogador desconectado.'});
        const invite = {id:randomUUID(),fromUserId,toUserId,fromName:String(socket.data.username||'Duelista'),
          senderSocketId:socket.id,deckId,expiresAt:Date.now()+SOCIAL_DUEL_INVITE_MS};
        socialDuelInvites.set(invite.id,invite);
        for(const target of targets)if(target.connected !== false)target.emit('chat:challenge:received',{
          id:invite.id,fromUserId,fromName:invite.fromName,expiresAt:invite.expiresAt});
        const timer = setTimeout(() => {
          if(socialDuelInvites.get(invite.id)!==invite)return;
          socialDuelInvites.delete(invite.id);
          io.sockets.sockets.get(invite.senderSocketId)?.emit('chat:challenge:status',{id:invite.id,status:'expired'});
          for(const target of io.sockets.sockets.values())if(Number(target.data?.userId)===toUserId)
            target.emit('chat:challenge:status',{id:invite.id,status:'expired'});
        },SOCIAL_DUEL_INVITE_MS);timer.unref?.();
        reply({ok:true,id:invite.id});
      }catch(e){reply({ok:false,error:e.message||'Não foi possível enviar o desafio.'});}
      finally{socialDuelPreparing.delete(fromUserId);}
    });

    socket.on('chat:challenge:respond', async (payload = {}, callback = () => {}) => {
      const reply = typeof callback === 'function' ? callback : () => {};
      const invite = socialDuelInvites.get(String(payload.id||''));
      if(!invite || invite.toUserId!==Number(socket.data.userId) || invite.expiresAt <= Date.now())
        return reply({ok:false,error:'O desafio não está mais disponível.'});
      if(!['accept','decline'].includes(payload.decision))return reply({ok:false,error:'Resposta inválida.'});
      socialDuelInvites.delete(invite.id); // trava contra respostas simultâneas
      const sender=io.sockets.sockets.get(invite.senderSocketId);
      const notify = (status) => {
        sender?.emit('chat:challenge:status',{id:invite.id,status});
        for(const target of io.sockets.sockets.values())if(Number(target.data?.userId)===invite.toUserId)
          target.emit('chat:challenge:status',{id:invite.id,status});
      };
      if(payload.decision==='decline'){notify('declined');return reply({ok:true});}
      const deckId=Number(payload.deckId);
      if(!Number.isSafeInteger(deckId)||deckId<=0){notify('failed');return reply({ok:false,error:'Selecione um deck válido.'});}
      if(!sender||sender.connected===false||socket.connected===false ||
         playerToDuel.has(invite.fromUserId) || playerToDuel.has(invite.toUserId) ||
         socialDuelPreparing.has(invite.fromUserId) || socialDuelPreparing.has(invite.toUserId) ||
         playerToPendingMatch.has(invite.fromUserId) || playerToPendingMatch.has(invite.toUserId) ||
         queue.some(p=>p.userId===invite.fromUserId||p.userId===invite.toUserId)){
        notify('failed');return reply({ok:false,error:'Um dos duelistas está ocupado ou desconectado.'});
      }
      socialDuelPreparing.add(invite.fromUserId);socialDuelPreparing.add(invite.toUserId);
      try{
        const result=await prepareMatch(io,
          {userId:invite.fromUserId,username:invite.fromName,socketId:sender.id,deckId:invite.deckId,ranked:false},
          {userId:invite.toUserId,username:socket.data.username,socketId:socket.id,deckId,ranked:false});
        if(!result.ok){notify('failed');return reply({ok:false,error:result.error||'Falha ao criar duelo.'});}
        notify('accepted');reply({ok:true});
      }catch(e){notify('failed');reply({ok:false,error:e.message||'Falha ao criar duelo.'});}
      finally{socialDuelPreparing.delete(invite.fromUserId);socialDuelPreparing.delete(invite.toUserId);}
    });

    socket.on('match:find', async (payload = {}, callback = () => {}) => {
      // Prevent two simultaneous async deck validations queueing the same account.
      const finderId = Number(socket.data.userId);
      if (pendingMatchSearches.has(finderId)) return callback({ok:false,error:'Busca de adversário já em andamento.'});
      pendingMatchSearches.add(finderId);
      try {
        if (socialDuelPreparing.has(finderId) || playerToDuel.has(socket.data.userId) || playerToPendingMatch.has(socket.data.userId)) return callback({ ok: false, error: 'Você já está em um duelo ou definindo quem começa.' });
        if (queue.some(entry => entry.userId === socket.data.userId)) return callback({ ok: false, error: 'Você já está na fila.' });
        const deckId = Number(payload.deckId);
        if (!Number.isSafeInteger(deckId) || deckId <= 0) return callback({ ok: false, error: 'Selecione um deck.' });
        const deck = await loadDeckForDuel(socket.data.userId, deckId);
        const ranked = payload.ranked !== false;
        if(ranked)await require('../services/competitive-seasons-016141.service').checkRankedAvailability();
        if (socket.connected === false) return callback({ok:false,error:'Conexão encerrada antes de iniciar a busca.'});
        const [[ratingRow]]=await pool.execute('SELECT rating FROM users WHERE id=?',[socket.data.userId]);
        if(!ratingRow)throw new Error('Jogador não encontrado.');
        const rating=Number(ratingRow.rating?? 0);
        if (socket.connected === false) return callback({ok:false,error:'Conexão encerrada antes de entrar na fila.'});
        const entry = { userId: socket.data.userId, username: socket.data.username, socketId: socket.id, deckId: deck.id, ranked, rating, queuedAt: Date.now() };
        const opponentIndex = require('../game/ranked-matchmaking').pickOpponent(queue,entry,Date.now());
        if (opponentIndex < 0) {
          queue.push(entry);
          socket.emit('match:waiting', { message: ranked
            ? `Buscando adversário ranqueado (mesma patente primeiro; expansão progressiva com proteção aos iniciantes).`
            : aiEnabled()?`Buscando jogador casual. Após ${botConfig().waitSeconds} segundos, poderá enfrentar a IA (treino sem premiação).`:'Buscando outro jogador no modo casual.' });
          callback({ ok: true, waiting: true });
          return;
        }
        const opponent = queue.splice(opponentIndex, 1)[0];
        callback({ ok: true, waiting: false });
        await prepareMatch(io, opponent, entry);
      } catch (error) { callback({ ok: false, error: error.message || 'Erro ao entrar na fila.' }); }
      finally { pendingMatchSearches.delete(finderId); }
    });

    socket.on('match:ranked-bot', async (_payload={}, callback=()=>{}) => {
      const entry=queue.find(e=>e.socketId===socket.id&&Number(e.userId)===Number(socket.data.userId)&&e.ranked);
      if(!entry||!offerRankedBot(io,entry,botConfig())||require('../game/ranked-matchmaking').pickOpponent(queue,entry,Date.now())>=0){return callback({ok:false,error:'Bot indisponível. Continue buscando um adversário.'});}
      const ok=await prepareBotMatch(io,entry,true);
      callback({ok:!!ok,error:ok?undefined:'Não foi possível iniciar o bot. A busca continua se você ainda estiver na fila.'});
    });

    socket.on('match:cancel', callback => {
      const index = queue.findIndex(entry => entry.socketId === socket.id);
      if (index >= 0) queue.splice(index, 1);
      const pendingId = playerToPendingMatch.get(Number(socket.data.userId));
      if (pendingId) cancelPendingMatch(io, pendingId, Number(socket.data.userId), 'O adversário saiu antes do início do duelo.');
      socket.emit('match:cancelled', { ok: true, message: 'Busca ou disputa cancelada.' });
      if (typeof callback === 'function') callback({ ok: true });
    });

    socket.on('duel:janken:choose', (payload = {}, callback = () => {}) => {
      handleJankenChoice(io, socket, payload, callback).catch(error => {
        callback({ ok: false, error: error.message || 'Não foi possível registrar a escolha.' });
      });
    });

    socket.on('duel:janken:turn-order', (payload = {}, callback = () => {}) => {
      handleJankenTurnDecision(io, socket, payload, callback).catch(error => {
        callback({ ok:false, error:error.message || 'Não foi possível escolher a ordem.' });
      });
    });

    socket.on('duel:resume', (_payload = {}, callback = () => {}) => {
      const duelId = Number(playerToDuel.get(Number(socket.data.userId)));
      if (!Number.isSafeInteger(duelId) || duelId <= 0) {
        if (resumePendingJanken(io, socket, callback)) return;
        return callback({ ok: false, noDuel: true });
      }
      resumeActiveDuel(io, socket, duelId, callback);
    });

    socket.on('duel:rejoin', (payload = {}, callback = () => {}) => {
      resumeActiveDuel(io, socket, Number(payload.duelId), callback);
    });

    async function performDuelAction(payload, callback) {
      const duelId = Number(payload.duelId || socket.data.duelId);
      const game = games.get(duelId);
      if (!game) return callback({ ok: false, error: 'Duelo não encontrado ou já finalizado.' });
      const participant = game.players?.[Number(socket.data.userId)];
      if (!participant || game.ai?.userId===Number(socket.data.userId)) return callback({ ok: false, error: 'Sua conta não participa deste duelo.' });
      if (participant.socketId !== socket.id) return callback({ ok: false, error: 'Este duelo foi aberto em outra guia. Continue jogando na guia ativa.' });
      if (clockExpired(game)) {
        void expireDuelClock(io, game).catch(error => console.error('Erro ao encerrar tempo:', error));
        return callback({ ok: false, error: 'Seu prazo expirou. Aguarde o resultado da partida.' });
      }
      const expectedRevision = payload.expectedRevision;
      if (expectedRevision != null && Number(expectedRevision) !== currentDuelRevision(game)) {
        return callback({ ok: false, stale: true, revision: currentDuelRevision(game), error: 'O duelo mudou antes desta jogada. Estado atualizado.' });
      }
      const action = payload.action || {};
      if (!['OCG_RESPONSE','SURRENDER'].includes(action.type)) return callback({ok:false,error:'Comando antigo desativado. Atualize a arena.'});
      if (action.type==='OCG_RESPONSE' && expectedRevision==null) return callback({ok:false,error:'Revisão obrigatória.'});
      const actionTurn = game.turn;
      const logStart = game.log.length;
      const actingPlayer = game.players[Number(socket.data.userId)];
      const activationCard = ['ACTIVATE_EFFECT', 'CHAIN_ACTIVATE'].includes(action.type)
        ? action.source === 'hand' ? actingPlayer?.hand?.[Number(action.handIndex)]
          : action.source === 'spell' ? actingPlayer?.field?.spells?.[Number(action.slot)]
            : action.source === 'monster' ? actingPlayer?.field?.monsters?.[Number(action.slot)] : null
        : null;
      const actionCardName = activationCard?.name || null;
      const activationSoundCard = action.type === 'ACTIVATE_FIELD_SPELL'
        ? actingPlayer?.field?.fieldSpell : activationCard;
      const activationType = String(activationSoundCard?.type || '');
      // AUDIO 0.16.140: categorizar SOMENTE apos applyAction.ok.
      // Os IDs da mao nunca sao enviados ao cliente; apenas o tipo do som.
      const activationAudioKind = Number(activationSoundCard?.id) === 72302403 ? 'swords'
        : action.type === 'ACTIVATE_FIELD_SPELL' ? 'fieldSpell'
        : /trap|armadilha/i.test(activationType) ? 'trap'
        : /spell|magia/i.test(activationType) ? 'spell'
        : activationCard ? 'cardEffect' : null;
      // Salvar somente referências públicas dos alvos escolhidos antes da resolução,
      // pois applyAction remove pendingChoice e pode mover as cartas do campo.
      const pending = action.type === 'RESOLVE_PENDING_CHOICE' ? game.pendingChoice : null;
      const selectedTargetRefs = pending && ['effect_target','effect_multi_target'].includes(pending.type)
        ? (pending.type === 'effect_multi_target' && Array.isArray(action.choiceIds)
          ? pending.candidates.filter(c => action.choiceIds.some(id => String(id) === String(c.choiceId)))
          : pending.candidates.filter(c => String(c.choiceId) === String(action.choiceId)))
          .map(c => c.ref).filter(ref => ref && ['monster','spell','fieldSpell'].includes(ref.zone)
            && game.players[Number(ref.ownerId)] && (ref.zone === 'fieldSpell'
              || (Number.isInteger(Number(ref.slot)) && Number(ref.slot) >= 0 && Number(ref.slot) < 5)))
          .map(ref => ({ownerId:Number(ref.ownerId),zone:ref.zone,slot:ref.zone === 'fieldSpell' ? null : Number(ref.slot)}))
        : [];
      const result = applyAction(game, socket.data.userId, action, { deferSpellTrapReveal: true });
      if (!result.ok) return callback({ ok: false, error: result.reason || 'Jogada inválida.' });
      advanceDuelRevision(game);
      syncDuelClock(game);
      scheduleDuelClock(io, game);
      const lastLog = game.log[game.log.length - 1];
      const newLogEntries = game.log.slice(logStart);
      // O histórico não segura a jogada: grava em fila (mantém a ordem) enquanto o estado já sai.
      game.eventWrites = (game.eventWrites || Promise.resolve())
        .then(() => writeEvent(duelId, socket.data.userId, action.type, { message: lastLog?.message }, actionTurn));
      const visualTypes = new Set(['SPECIAL_SUMMON', 'FUSION_SUMMON', 'RITUAL_SUMMON', 'TOON_SUMMON']);
      const visualEvents = [];
      // Ativações, invocações, tributos, revelações, ataques e alvos: só dados públicos.
      for(const event of visualEventsFor(game,result.ocgEvents||[],socket.data.userId))visualEvents.push({duelId,...event});
      // Apenas após applyAction.ok: notifica SFX público, nunca descarta uma
      // jogada inválida ou revela conteúdo oculto das mãos/decks.
      if (activationAudioKind && ['ACTIVATE_EFFECT','CHAIN_ACTIVATE','ACTIVATE_FIELD_SPELL'].includes(action.type)) {
        visualEvents.push({ duelId, type: 'CARD_AUDIO', playerId: socket.data.userId, audioKind: activationAudioKind });
      }
      // Tributos confirmados: nenhum som antes da validacao do motor.
      if (['SUMMON','ULTIMATE_OFFERING_SUMMON','TOON_SUMMON'].includes(action.type)
        && Array.isArray(action.tributeSlots) && action.tributeSlots.length) {
        visualEvents.push({ duelId, type: 'CARD_AUDIO', playerId: socket.data.userId, audioKind: 'tribute' });
      }
      if (selectedTargetRefs.length) visualEvents.push({duelId,type:'TARGET_SELECTED',playerId:socket.data.userId,targets:selectedTargetRefs});
      if (action.type === 'ATTACK') {
        visualEvents.push({ duelId, type: 'ATTACK', playerId: socket.data.userId,
          attackerSlot: Number(action.attackerSlot), targetPlayerId: game.playerOrder.find(id => Number(id) !== Number(socket.data.userId)) ?? null, targetSlot: action.targetSlot == null ? null : Number(action.targetSlot) });
      } else if (visualTypes.has(action.type)) {
        const current = game.players[socket.data.userId];
        const slot = Number.isInteger(result.slot) ? result.slot : current.field.monsters.findIndex(monster => monster && monster.summonMethod === ({ SPECIAL_SUMMON: 'special', FUSION_SUMMON: 'fusion', RITUAL_SUMMON: 'ritual', TOON_SUMMON: 'special' }[action.type]) && monster.summonedThisTurn);
        visualEvents.push({ duelId, type: action.type, playerId: socket.data.userId, targetSlot: slot, cardName: current.field.monsters[slot]?.name || null });
      } else if (['ACTIVATE_EFFECT', 'CHAIN_ACTIVATE'].includes(action.type)) {
        // Magias/Armadilhas ficam expostas fisicamente na zona por 1 s.
        // Nesse intervalo não enviamos o toast FX "CARTA ATIVADA"; efeitos de monstro
        // e ativações sem janela de exibição continuam com os efeitos visuais normais.
        if (!result.activationRevealPending) {
          visualEvents.push({ duelId, type: action.type === 'CHAIN_ACTIVATE' ? 'CHAIN_ACTIVATE' : 'EFFECT_ACTIVATED',
            playerId: socket.data.userId, sourceZone: action.source === 'spell' ? 'spell' : action.source === 'monster' ? 'monster' : 'hand',
            sourceSlot: Number.isInteger(Number(action.slot)) ? Number(action.slot) : null,
            targetRef: action.target && ['monster','spell','fieldSpell'].includes(action.target.zone)
              && game.players[Number(action.target.ownerId)]
              && (action.target.zone === 'fieldSpell' || (Number.isInteger(Number(action.target.slot)) && Number(action.target.slot)>=0 && Number(action.target.slot)<5))
              ? {ownerId:Number(action.target.ownerId),zone:action.target.zone,slot:action.target.zone==='fieldSpell'?null:Number(action.target.slot)} : null,
            effectKey: result.effectKey || null, cardName: actionCardName });
        }
      }
      const buildTriggerVisualEvent = entry => {
        const eventCardId = Number(entry.cardId);
        const matchesTriggerCard = card => Boolean(card && (
          (Number.isFinite(eventCardId) && eventCardId > 0 && Number(card.id ?? card.cardId ?? card.card_id) === eventCardId)
          || (!(Number.isFinite(eventCardId) && eventCardId > 0) && entry.cardName && String(card.name || '').trim().toLowerCase() === String(entry.cardName).trim().toLowerCase())
        ));
        const explicitPlayerId = Number(entry.playerId);
        let resolvedPlayerId = game.players[explicitPlayerId] ? explicitPlayerId : null;
        if (resolvedPlayerId === null) {
          const ownerEntry = game.playerOrder.map(id => ({ id: Number(id), player: game.players[id] })).find(({ player }) =>
            (player?.field?.monsters || []).some(matchesTriggerCard) || (player?.graveyard || []).some(matchesTriggerCard));
          if (ownerEntry) resolvedPlayerId = ownerEntry.id;
        }
        const effectOwner = resolvedPlayerId === null ? null : game.players[resolvedPlayerId];
        const sourceSlot = (effectOwner?.field?.monsters || []).findIndex(matchesTriggerCard);
        return { duelId, type: 'TRIGGER_EFFECT_ACTIVATED', playerId: resolvedPlayerId, sourceZone: 'trigger', sourceSlot: sourceSlot >= 0 ? sourceSlot : null, cardId: Number.isFinite(eventCardId) && eventCardId > 0 ? eventCardId : null, cardName: entry.cardName || 'Efeito de monstro' };
      };
      for (const entry of newLogEntries) {
        if (entry?.eventType === 'EFFECT_TRIGGERED') visualEvents.push(buildTriggerVisualEvent(entry));
      }
      if (game.status === 'finished') {
        try { await persistDuelResult(game, duelId, io); game.resultPersistenceError = false; }
        catch (error) { game.resultPersistenceError = true; console.error('Falha ao persistir resultado/recompensas do duelo:', error.message); }
        for (const id of game.playerOrder) playerToDuel.delete(id);
      }
      emitGame(io, game);
      for (const visualEvent of visualEvents) {
        for (const id of game.playerOrder) {
          const playerSocket = io.sockets.sockets.get(game.players[id].socketId);
          if (playerSocket) playerSocket.emit('duel:visual-event', visualEvent);
        }
      }
      if (result.activationRevealPending && result.activationRevealId) {
        const revealId = result.activationRevealId;
        setTimeout(() => {
          void queueDuelWork(duelId, async () => {
          if (games.get(duelId) !== game || game.status !== 'active'
            || String(game.pendingActivationReveal?.id) !== String(revealId)) return;
          const logStartAtReveal = game.log.length;
          const completed = completePendingActivationReveal(game, revealId);
          if (!completed.ok) return;
          advanceDuelRevision(game);
          if (game.status === 'finished') {
            try { await persistDuelResult(game, duelId, io); game.resultPersistenceError = false; }
            catch (error) { game.resultPersistenceError = true; console.error('Falha ao persistir resultado/recompensas do duelo:', error.message); }
            for (const id of game.playerOrder) playerToDuel.delete(id);
          }
          emitGame(io, game);
          const revealLogEntries = game.log.slice(logStartAtReveal);
          for (const entry of revealLogEntries) {
            if (entry?.eventType !== 'EFFECT_TRIGGERED') continue;
            const event = buildTriggerVisualEvent(entry);
            for (const id of game.playerOrder) {
              const playerSocket = io.sockets.sockets.get(game.players[id].socketId);
              if (playerSocket) playerSocket.emit('duel:visual-event', event);
            }
          }
          }).catch(error => console.error('Erro ao resolver revelação em fila:', error));
        }, ACTIVATION_REVEAL_DELAY_MS);
      }
      callback({ ok: true, revision: currentDuelRevision(game) });
    }

    // Read-only history, restricted to the authenticated participant's current socket.
    // No writeEvent, SQL or broadcast; the session owns and clears the records.
    socket.on('duel:history', (payload = {}, callback = () => {}) => {
      if(typeof callback!=='function')return;
      const duelId=Number(payload?.duelId),userId=Number(socket.data.userId),before=payload?.before;
      const game=games.get(duelId);
      if(!Number.isSafeInteger(duelId)||!game||game.status!=='active'||game.players?.[userId]?.socketId!==socket.id)return callback({ok:false,error:'Histórico indisponível.'});
      if(before!==undefined&&(!Number.isSafeInteger(before)||before<=0))return callback({ok:false,error:'Página inválida.'});
      const now=Date.now();if(now-(socket.data.lastHistoryRead||0)<150)return callback({ok:false,error:'Aguarde um instante e tente novamente.'});
      socket.data.lastHistoryRead=now;
      try{const page=duelHistoryFor(game,userId,before);return callback(page?{ok:true,...page}:{ok:false,error:'Histórico indisponível.'});}catch{return callback({ok:false,error:'Não foi possível carregar os logs.'});}
    });

    socket.on('duel:action', (payload = {}, callback = () => {}) => {
      const reply = typeof callback === 'function' ? callback : () => {};
      const duelId = Number(payload?.duelId || socket.data.duelId);
      const userId = Number(socket.data.userId);
      const game = games.get(duelId);
      if (!game || !game.players?.[userId]) return reply({ ok: false, error: 'Duelo não encontrado ou acesso negado.' });
      const claim = registerDuelActionReceipt(duelId, userId, payload);
      if (claim.error) return reply({ ok: false, error: claim.error });
      if (claim.duplicate && claim.record.promise) {
        // Não reenviar eventos nem aplicar efeitos: somente devolver o ACK original.
        void claim.record.promise.then(reply, error => reply({ ok: false, error: error.message || 'Falha ao confirmar jogada.' }));
        return;
      }
      const task = queueDuelWork(duelId, async () => {
        let outcome;
        await performDuelAction(payload, result => { outcome = result; });
        return outcome || { ok: false, error: 'Não foi possível confirmar a jogada.' };
      }).catch(error => {
        console.error('Erro ao processar jogada ordenada:', error);
        return { ok: false, error: 'Falha ao processar a jogada. Reconecte para sincronizar o duelo.' };
      });
      if (claim.record) {
        claim.record.promise = task;
        void task.then(() => { claim.record.completed = true; });
      }
      void task.then(result => {
        if (result.stale && game.status === 'active' && game.players[userId]?.socketId === socket.id) {
          socket.emit('duel:state', publicDuelView(game, userId));
        }
        reply(result);
      });
    });

    socket.on('disconnect', () => {
      for(const [key,invite] of socialDuelInvites){
        if(invite.senderSocketId!==socket.id)continue;
        socialDuelInvites.delete(key);
        for(const target of io.sockets.sockets.values())if(Number(target.data?.userId)===invite.toUserId)
          target.emit('chat:challenge:status',{id:key,status:'expired'});
      }

      const queuedIndex = queue.findIndex(entry => entry.socketId === socket.id);
      if (queuedIndex >= 0) queue.splice(queuedIndex, 1);
      const pendingId = playerToPendingMatch.get(Number(socket.data.userId));
      if (pendingId) {
        const pending = pendingMatches.get(pendingId);
        const entry = pending?.players.find(p => Number(p.userId) === Number(socket.data.userId));
        if (entry?.socketId === socket.id) entry.socketId = null;
        // Não cancelar o jokenpô: o relógio continua e a conta pode retomar
        // no mesmo round. Se não retornar, a escolha expira normalmente.
      }
      // Atualizar a página, perder Wi-Fi ou trocar de guia não gera derrota.
      // O servidor conserva o estado do duelo e o cronômetro continua correndo.
      const duelId = playerToDuel.get(socket.data.userId);
      if (duelId) {
        const game = games.get(duelId);
        if (game && game.status === 'active' && game.players?.[Number(socket.data.userId)]?.socketId === socket.id) {
          game.players[Number(socket.data.userId)].socketId = null;
        }
      }
    });
  });
}

function getLiveMonitoringSnapshot(io) {
  return require('../services/admin-live-monitor.service').liveSnapshot(io, {
    games, queue, pendingMatches, playerToDuel
  });
}
module.exports = { registerDuelSocketHandlers, duelPresenceFor, launchTournamentMatch, loadDeckForDuel, getLiveMonitoringSnapshot };
