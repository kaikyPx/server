'use strict';
const { pool } = require('../config/database');
const { TERMS_VERSION, PRIVACY_VERSION } = require('./legal-documents.service');
let schemaReady = false;
let schemaPromise = null;
const createTableSQL = `CREATE TABLE IF NOT EXISTS user_legal_acceptances (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 terms_version VARCHAR(24) NOT NULL,
 privacy_version VARCHAR(24) NOT NULL,
 accepted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 source VARCHAR(24) NOT NULL DEFAULT 'web',
 UNIQUE KEY uq_legal_acceptance_version (user_id, terms_version, privacy_version),
 CONSTRAINT fk_legal_acceptance_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB`;
function validAcknowledgement(body) {
 return body?.legalAccepted === true && body?.termsVersion === TERMS_VERSION && body?.privacyVersion === PRIVACY_VERSION;
}
async function ensureSchema() {
 if (schemaReady) return;
 if (!schemaPromise) {
   schemaPromise = (async () => {
     try { await pool.query('SELECT id FROM user_legal_acceptances LIMIT 0'); }
     catch (error) {
       if (error.code !== 'ER_NO_SUCH_TABLE') throw error;
       await pool.query(createTableSQL);
     }
     schemaReady = true;
   })().catch(error => { schemaPromise = null; throw error; });
 }
 return schemaPromise;
}
async function recordAcceptance(connection, userId) {
 return connection.execute('INSERT INTO user_legal_acceptances (user_id,terms_version,privacy_version,source) VALUES (?,?,?,?)',
 [userId, TERMS_VERSION, PRIVACY_VERSION, 'web']);
}
module.exports = { validAcknowledgement, ensureSchema, recordAcceptance, TERMS_VERSION, PRIVACY_VERSION };
