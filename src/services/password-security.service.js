'use strict';
// Recuperação de senha e auditoria de alterações. Nunca armazena senhas ou tokens em texto puro.
const crypto = require('node:crypto');
const { pool } = require('../config/database');

const RESET_TTL_MINUTES = 20;
const RESET_COOLDOWN_SECONDS = 120;
const RESET_SUCCESS_MESSAGE = 'Se o e-mail estiver cadastrado, você receberá instruções para redefinir sua senha.';
const RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
let schemaReady = false;
let schemaPending = null;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS user_auth_versions (
    user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    token_version INT UNSIGNED NOT NULL DEFAULT 0,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_auth_version_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS user_password_reset_tokens (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at DATETIME NOT NULL,
    used_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_password_reset_hash (token_hash),
    INDEX idx_password_reset_user (user_id, created_at),
    CONSTRAINT fk_password_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS user_password_change_audit (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    target_user_id BIGINT UNSIGNED NOT NULL,
    actor_user_id BIGINT UNSIGNED NULL,
    change_method VARCHAR(24) NOT NULL,
    reason VARCHAR(200) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_password_audit_target (target_user_id, created_at),
    CONSTRAINT fk_password_audit_target FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_password_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB`
];
const invalid = (message, status = 400) => Object.assign(new Error(message), { status });
function positiveId(id) {
  const value = Number(id);
  if (!Number.isSafeInteger(value) || value <= 0) throw invalid('ID de jogador inválido.');
  return value;
}
function validateNewPassword(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 72 || Buffer.byteLength(value, 'utf8') > 72) {
    throw invalid('A nova senha deve ter entre 8 e 72 caracteres e até 72 bytes.');
  }
  return value;
}
function digestToken(raw) { return crypto.createHash('sha256').update(raw).digest('hex'); }
function validToken(raw) { return typeof raw === 'string' && RESET_TOKEN_PATTERN.test(raw); }

async function ensurePasswordSecuritySchema(db = pool) {
  if (db !== pool) { for (const statement of SCHEMA) await db.execute(statement); return; }
  if (schemaReady) return;
  if (!schemaPending) {
    schemaPending = (async () => {
      for (const statement of SCHEMA) await db.execute(statement);
      schemaReady = true;
    })().finally(() => { schemaPending = null; });
  }
  return schemaPending;
}
async function getAuthVersion(userId, db = pool) {
  const id = positiveId(userId);
  await ensurePasswordSecuritySchema(db);
  const [rows] = await db.execute('SELECT token_version FROM user_auth_versions WHERE user_id=? LIMIT 1', [id]);
  return Number(rows[0]?.token_version || 0);
}
async function isSessionCurrent(claims, db = pool) {
  if (!claims || !/^[1-9]\d*$/.test(String(claims.sub ?? ''))) return false;
  const version = Number(claims.sv ?? 0); // tokens antigos eram emitidos antes da versão de sessão.
  if (!Number.isSafeInteger(version) || version < 0) return false;
  const id = positiveId(claims.sub);
  const [accounts] = await db.execute('SELECT id FROM users WHERE id=? LIMIT 1', [id]);
  if (!accounts.length) return false; // uma sessão Beta não pode autenticar uma conta apagada.
  return (await getAuthVersion(id, db)) === version;
}
async function bumpAuthVersion(connection, userId) {
  await connection.execute(`INSERT INTO user_auth_versions (user_id,token_version) VALUES (?,1)
    ON DUPLICATE KEY UPDATE token_version=token_version+1`, [userId]);
}
async function revokeResetTokens(connection, userId) {
  await connection.execute(`UPDATE user_password_reset_tokens SET used_at=NOW()
    WHERE user_id=? AND used_at IS NULL`, [userId]);
}
function validateReason(reason) {
  const value = typeof reason === 'string' ? reason.trim() : '';
  if (value.length < 5 || value.length > 200) throw invalid('Informe um motivo de 5 a 200 caracteres.');
  return value;
}

// Deve ser invocado SOMENTE após a ACL de administrador da rota Pegasus.
async function adminSetPassword({ actorId, targetId, adminPassword, newPassword, reason }, db = pool, bcrypt = require('bcryptjs')) {
  const actor = positiveId(actorId);
  const target = positiveId(targetId);
  const password = validateNewPassword(newPassword);
  const auditReason = validateReason(reason);
  if (typeof adminPassword !== 'string' || adminPassword.length > 256 || !adminPassword) throw invalid('Confirme a sua senha de administrador.');
  await ensurePasswordSecuritySchema(db);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [admins] = await connection.execute('SELECT id,password_hash FROM users WHERE id=? FOR UPDATE', [actor]);
    if (!admins.length || !(await bcrypt.compare(adminPassword, admins[0].password_hash))) {
      throw invalid('Sua senha de administrador está incorreta.', 403);
    }
    const [targets] = actor === target ? [[{ id: actor }]] : await connection.execute('SELECT id FROM users WHERE id=? FOR UPDATE', [target]);
    if (!targets.length) throw invalid('Jogador não encontrado.', 404);
    const passwordHash = await bcrypt.hash(password, 12);
    await connection.execute('UPDATE users SET password_hash=? WHERE id=?', [passwordHash, target]);
    await bumpAuthVersion(connection, target);
    await revokeResetTokens(connection, target);
    await connection.execute(`INSERT INTO user_password_change_audit
      (target_user_id,actor_user_id,change_method,reason) VALUES (?,?,'admin_reset',?)`, [target, actor, auditReason]);
    await connection.commit();
    return { ok: true, playerId: target, message: 'Senha redefinida. As sessões antigas desta conta foram invalidadas.' };
  } catch (error) {
    try { await connection.rollback(); } catch (_ignored) { /* propaga erro original */ }
    throw error;
  } finally { connection.release(); }
}

async function createResetRequest(email, db = pool) {
  const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || normalized.length > 190) throw invalid('Informe um e-mail válido.');
  await ensurePasswordSecuritySchema(db);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [users] = await connection.execute('SELECT id FROM users WHERE email=? LIMIT 1 FOR UPDATE', [normalized]);
    if (!users.length) { await connection.commit(); return null; }
    const userId = Number(users[0].id);
    const [recent] = await connection.execute(`SELECT id FROM user_password_reset_tokens
      WHERE user_id=? AND created_at>DATE_SUB(NOW(),INTERVAL ${RESET_COOLDOWN_SECONDS} SECOND)
      LIMIT 1`, [userId]);
    if (recent.length) { await connection.commit(); return null; }
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = digestToken(token);
    await revokeResetTokens(connection, userId);
    await connection.execute(`INSERT INTO user_password_reset_tokens (user_id,token_hash,expires_at)
      VALUES (?,?,DATE_ADD(NOW(),INTERVAL ${RESET_TTL_MINUTES} MINUTE))`, [userId, tokenHash]);
    await connection.commit();
    return { email: normalized, token, tokenHash };
  } catch (error) {
    try { await connection.rollback(); } catch (_ignored) { /* propaga erro original */ }
    throw error;
  } finally { connection.release(); }
}
async function cancelResetRequest(tokenHash, db = pool) {
  await db.execute('UPDATE user_password_reset_tokens SET used_at=NOW() WHERE token_hash=? AND used_at IS NULL', [tokenHash]);
}
async function isResetTokenValid(token, db = pool) {
  if (!validToken(token)) return false;
  await ensurePasswordSecuritySchema(db);
  const [rows] = await db.execute(`SELECT id FROM user_password_reset_tokens
    WHERE token_hash=? AND used_at IS NULL AND expires_at>NOW() LIMIT 1`, [digestToken(token)]);
  return rows.length > 0;
}
async function finishResetRequest({ token, newPassword }, db = pool, bcrypt = require('bcryptjs')) {
  if (!validToken(token)) throw invalid('O link de recuperação é inválido ou expirou.', 400);
  const password = validateNewPassword(newPassword);
  await ensurePasswordSecuritySchema(db);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [requests] = await connection.execute(`SELECT id,user_id FROM user_password_reset_tokens
      WHERE token_hash=? AND used_at IS NULL AND expires_at>NOW() LIMIT 1 FOR UPDATE`, [digestToken(token)]);
    if (!requests.length) throw invalid('O link de recuperação é inválido, expirou ou já foi utilizado.', 400);
    const userId = Number(requests[0].user_id);
    const [users] = await connection.execute('SELECT id FROM users WHERE id=? FOR UPDATE', [userId]);
    if (!users.length) throw invalid('O link de recuperação não está mais disponível.', 400);
    const passwordHash = await bcrypt.hash(password, 12);
    await connection.execute('UPDATE users SET password_hash=? WHERE id=?', [passwordHash, userId]);
    await bumpAuthVersion(connection, userId);
    await revokeResetTokens(connection, userId);
    await connection.execute(`INSERT INTO user_password_change_audit
      (target_user_id,actor_user_id,change_method,reason) VALUES (?,NULL,'email_reset',?)`, [userId, 'Recuperação confirmada por link de uso único enviado ao e-mail cadastrado']);
    await connection.commit();
    return { ok: true, playerId: userId, message: 'Senha redefinida com sucesso. Entre novamente com sua nova senha.' };
  } catch (error) {
    try { await connection.rollback(); } catch (_ignored) { /* propaga erro original */ }
    throw error;
  } finally { connection.release(); }
}

module.exports = { RESET_TTL_MINUTES, RESET_SUCCESS_MESSAGE, validToken, digestToken,
  validateNewPassword, ensurePasswordSecuritySchema, getAuthVersion, isSessionCurrent,
  adminSetPassword, createResetRequest, cancelResetRequest, isResetTokenValid, finishResetRequest };
