'use strict';

const crypto = require('node:crypto');
const { pool } = require('../config/database');

const PAGE_SIZE = 20;
const MAX_ADJUSTMENT = 1_000_000_000;
const MAX_SAFE_BALANCE = BigInt(Number.MAX_SAFE_INTEGER);
const CURRENCIES = Object.freeze({ coins: 'coins', diamonds: 'diamonds', tournament_chips: 'tournament_chips' });
const badRequest = message => Object.assign(new Error(message), { status: 400 });
let auditReady = false;
let auditPending = null;

function parsePlayerId(value) {
  const stringId = String(value ?? '');
  const id = Number(stringId);
  if (!/^[1-9]\d*$/.test(stringId) || !Number.isSafeInteger(id)) throw badRequest('ID de jogador inválido.');
  return id;
}

function parsePage(value) {
  const page = Number(value ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw badRequest('Página inválida.');
  return page;
}

function safeSearch(value) {
  if (typeof value !== 'string' && value !== undefined) throw badRequest('Busca inválida.');
  const query = String(value || '').trim();
  if (query.length > 80) throw badRequest('A busca deve ter até 80 caracteres.');
  return query;
}

function mapPlayer(row) {
  return {
    id: Number(row.id), name: row.username, email: row.email,
    avatarUrl: row.avatar_url || null, rating: Number(row.rating),
    coins: String(row.coins), diamonds: String(row.diamonds),
    tournamentChips: String(row.tournament_chips), createdAt: row.created_at
  };
}

async function listPlayers({ q = '', page = 1 } = {}, db = pool) {
  const search = safeSearch(q);
  const pageNumber = parsePage(page);
  const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
  const where = search ? "WHERE (username LIKE ? ESCAPE '\\\\' OR email LIKE ? ESCAPE '\\\\' OR CAST(id AS CHAR)=?)" : '';
  const args = search ? [pattern, pattern, search] : [];
  const [[count], [rows]] = await Promise.all([
    db.execute(`SELECT COUNT(*) AS total FROM users ${where}`, args),
    db.execute(`SELECT id,username,email,avatar_url,rating,CAST(coins AS CHAR) AS coins,
      CAST(diamonds AS CHAR) AS diamonds,CAST(tournament_chips AS CHAR) AS tournament_chips,created_at
      FROM users ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, [...args, PAGE_SIZE, (pageNumber - 1) * PAGE_SIZE])
  ]);
  return { page: pageNumber, pageSize: PAGE_SIZE, total: Number(count[0]?.total || 0),
    players: rows.map(mapPlayer) };
}

async function ensureAdminPlayerAudit(db = pool) {
  if (db !== pool) return db.execute(AUDIT_TABLE_SQL);
  if (auditReady) return;
  if (!auditPending) {
    auditPending = db.execute(AUDIT_TABLE_SQL).then(() => { auditReady = true; })
      .finally(() => { auditPending = null; });
  }
  return auditPending;
}

const AUDIT_TABLE_SQL = `CREATE TABLE IF NOT EXISTS admin_player_actions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  target_user_id BIGINT UNSIGNED NOT NULL,
  actor_user_id BIGINT UNSIGNED NOT NULL,
  resource VARCHAR(30) NOT NULL,
  change_amount BIGINT NOT NULL,
  balance_before BIGINT UNSIGNED NOT NULL,
  balance_after BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(200) NOT NULL,
  request_key VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_admin_player_request (request_key),
  INDEX idx_admin_player_actions_target (target_user_id, created_at),
  FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB`;

async function getPlayerDetail(id, db = pool) {
  const playerId = parsePlayerId(id);
  await ensureAdminPlayerAudit(db);
  const [rows] = await db.execute(`SELECT id,username,email,avatar_url,rating,
    CAST(coins AS CHAR) AS coins,CAST(diamonds AS CHAR) AS diamonds,
    CAST(tournament_chips AS CHAR) AS tournament_chips,created_at FROM users WHERE id=? LIMIT 1`, [playerId]);
  if (!rows.length) throw Object.assign(new Error('Jogador não encontrado.'), { status: 404 });
  const [decks, collection, duels, economic, adminActions] = await Promise.all([
    db.execute('SELECT COUNT(*) AS total FROM decks WHERE user_id=?', [playerId]),
    db.execute('SELECT COUNT(DISTINCT card_id) AS unique_cards,COALESCE(SUM(quantity),0) AS total_cards FROM user_cards WHERE user_id=?', [playerId]),
    db.execute(`SELECT COUNT(*) AS total,
      COALESCE(SUM(status='finished'),0) AS finished,
      COALESCE(SUM(status='finished' AND winner_id=?),0) AS wins
      FROM duels WHERE player1_id=? OR player2_id=?`, [playerId, playerId, playerId]),
    db.execute(`SELECT id,action_type,coin_delta,diamond_delta,tournament_chip_delta,card_id,quantity,details,created_at
      FROM user_economy_log WHERE user_id=? ORDER BY id DESC LIMIT 20`, [playerId]),
    db.execute(`SELECT a.id,a.resource,a.change_amount,CAST(a.balance_before AS CHAR) AS balance_before,
      CAST(a.balance_after AS CHAR) AS balance_after,a.reason,a.actor_user_id,
      u.username AS actor_name,a.created_at FROM admin_player_actions a
      JOIN users u ON u.id=a.actor_user_id WHERE a.target_user_id=? ORDER BY a.id DESC LIMIT 20`, [playerId])
  ]);
  const econRows = economic[0];
  return {
    player: mapPlayer(rows[0]),
    stats: { decks: Number(decks[0][0]?.total || 0), uniqueCards: Number(collection[0][0]?.unique_cards || 0),
      totalCards: Number(collection[0][0]?.total_cards || 0), duels: Number(duels[0][0]?.total || 0),
      finished: Number(duels[0][0]?.finished || 0), wins: Number(duels[0][0]?.wins || 0) },
    economy: econRows.map(row => ({ id: Number(row.id), actionType: row.action_type,
      coins: String(row.coin_delta), diamonds: String(row.diamond_delta),
      tournamentChips: String(row.tournament_chip_delta), cardId: row.card_id ? String(row.card_id) : null,
      quantity: Number(row.quantity || 0), createdAt: row.created_at })),
    adjustments: adminActions[0].map(row => ({ id: Number(row.id), resource: row.resource,
      delta: String(row.change_amount), before: String(row.balance_before), after: String(row.balance_after),
      reason: row.reason, adminId: Number(row.actor_user_id), adminName: row.actor_name, createdAt: row.created_at }))
  };
}

function validateAdjustment(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw badRequest('Operação inválida.');
  const currency = input.currency;
  if (!Object.hasOwn(CURRENCIES, currency)) throw badRequest('Recurso inválido.');
  if (!['add', 'remove'].includes(input.operation)) throw badRequest('Escolha adicionar ou remover recursos.');
  if (typeof input.amount !== 'number' || !Number.isSafeInteger(input.amount) || input.amount < 1 || input.amount > MAX_ADJUSTMENT) {
    throw badRequest('Informe uma quantidade inteira entre 1 e 1.000.000.000.');
  }
  if (typeof input.reason !== 'string' || input.reason.trim().length < 5 || input.reason.trim().length > 200) {
    throw badRequest('Informe um motivo com 5 a 200 caracteres para a auditoria.');
  }
  if (input.requestKey !== undefined && (typeof input.requestKey !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(input.requestKey))) {
    throw badRequest('Identificador da operação inválido.');
  }
  return { currency, amount: input.amount, operation: input.operation,
    reason: input.reason.trim(), requestKey: input.requestKey || crypto.randomUUID() };
}

async function adjustPlayerResources(actor, target, input, db = pool) {
  const adminId = parsePlayerId(actor);
  const targetId = parsePlayerId(target);
  const adjustment = validateAdjustment(input);
  await ensureAdminPlayerAudit(db);
  const column = CURRENCIES[adjustment.currency]; // Identificador vindo apenas de whitelist interna.
  const delta = (adjustment.operation === 'add' ? 1 : -1) * adjustment.amount;
  const signed = BigInt(delta);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(`SELECT id,username,CAST(${column} AS CHAR) AS balance FROM users WHERE id=? FOR UPDATE`, [targetId]);
    if (!rows.length) throw Object.assign(new Error('Jogador não encontrado.'), { status: 404 });
    const balance = BigInt(rows[0].balance);
    const updated = balance + signed;
    if (updated < 0n) throw Object.assign(new Error('Saldo insuficiente para remover essa quantidade.'), { status: 409 });
    if (updated > MAX_SAFE_BALANCE) throw Object.assign(new Error('Saldo ultrapassaria o limite seguro do jogo.'), { status: 409 });
    // A chave única impede que reenvios creditem/descontam duas vezes.
    const [audit] = await connection.execute(`INSERT INTO admin_player_actions
      (target_user_id,actor_user_id,resource,change_amount,balance_before,balance_after,reason,request_key)
      VALUES (?,?,?,?,?,?,?,?)`, [targetId, adminId, column, delta, balance.toString(), updated.toString(), adjustment.reason, adjustment.requestKey]);
    await connection.execute(`UPDATE users SET ${column}=? WHERE id=?`, [updated.toString(), targetId]);
    const amounts = { coins: 0, diamonds: 0, tournament_chips: 0 };
    amounts[column] = delta;
    await connection.execute(`INSERT INTO user_economy_log
      (user_id,action_type,coin_delta,diamond_delta,tournament_chip_delta,quantity,details)
      VALUES (?,?,?,?,?,0,?)`, [targetId, 'admin_resource_adjustment', amounts.coins, amounts.diamonds,
      amounts.tournament_chips, JSON.stringify({ actorId: adminId, reason: adjustment.reason,
        resource: column, before: balance.toString(), after: updated.toString(), auditId: audit.insertId })]);
    await connection.commit();
    return { ok: true, actionId: Number(audit.insertId), playerId: targetId,
      name: rows[0].username, currency: column, delta, before: balance.toString(), after: updated.toString() };
  } catch (error) {
    try { await connection.rollback(); } catch (_ignored) { /* erro original prevalece */ }
    if (error.code === 'ER_DUP_ENTRY') throw Object.assign(new Error('Esta operação já foi processada. Recarregue o histórico antes de repetir.'), { status: 409 });
    throw error;
  } finally { connection.release(); }
}

module.exports = { PAGE_SIZE, MAX_ADJUSTMENT, CURRENCIES, parsePlayerId, parsePage, safeSearch,
  validateAdjustment, ensureAdminPlayerAudit, listPlayers, getPlayerDetail, adjustPlayerResources };
