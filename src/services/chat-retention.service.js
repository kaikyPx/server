'use strict';

const DAY_MS = 24 * 60 * 60 * 1000;
const RESET_UTC_MS = 6 * 60 * 60 * 1000; // 03:00 em Brasília/Fortaleza (UTC-03).
const CHECK_MS = 30_000;
const BATCH_SIZE = 1000;
const MAX_BATCHES = 10;
// Lista fechada: não inclui anúncios, mural, convites ou registros de auditoria.
const TABLES = Object.freeze(['game_global_chat_messages', 'game_private_chat_messages', 'clan_chat_messages']);

function latestCutoff(now = Date.now()) {
  return Math.floor((now - RESET_UTC_MS) / DAY_MS) * DAY_MS + RESET_UTC_MS;
}

async function purgeBefore(db, cutoff) {
  if (!Number.isSafeInteger(cutoff) || latestCutoff(cutoff) !== cutoff) throw new Error('Invalid chat cutoff');
  let complete = true;
  let deleted = 0;
  for (const table of TABLES) {
    let finished = false;
    for (let i = 0; i < MAX_BATCHES; i++) {
      // TIMESTAMP e FROM_UNIXTIME usam o mesmo fuso da sessão MySQL.
      // Preserva mensagens criadas no instante do corte ou depois, mesmo em recuperação tardia.
      const [result] = await db.execute(`DELETE FROM ${table} WHERE created_at < FROM_UNIXTIME(?) ORDER BY id LIMIT ${BATCH_SIZE}`, [cutoff / 1000]);
      deleted += result.affectedRows;
      if (result.affectedRows < BATCH_SIZE) { finished = true; break; }
    }
    if (!finished) complete = false;
  }
  return { complete, deleted };
}

function createChatRetention({ db, notify = () => {}, now = Date.now, onError = error => console.error('[CHAT]', error.message) }) {
  let running = false;
  let lastCompletedCutoff = -Infinity;
  return async function tick() {
    const cutoff = latestCutoff(now());
    if (running || cutoff <= lastCompletedCutoff) return false;
    running = true;
    try {
      const result = await purgeBefore(db, cutoff);
      if (result.complete) {
        // A notificação é apenas uma invalidação de cache, sem texto para o jogador.
        await notify();
        lastCompletedCutoff = cutoff;
      }
      return result.complete;
    } catch (error) {
      onError(error);
      return false;
    } finally { running = false; }
  };
}

function startChatRetention(options) {
  const tick = createChatRetention(options);
  void tick(); // Recupera o último corte caso o servidor estivesse desligado às 03h.
  const timer = setInterval(() => void tick(), CHECK_MS);
  timer.unref?.();
  return () => clearInterval(timer);
}

module.exports = { latestCutoff, purgeBefore, createChatRetention, startChatRetention };
