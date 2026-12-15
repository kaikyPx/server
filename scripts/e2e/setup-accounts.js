'use strict';
// Cria (ou reaproveita) 2 contas de teste e monta um deck ativo para cada uma.
// Conta A: Fusão/Ritual (Polymerization + Flame Swordsman no Extra). Conta B: só Monstros Normais (usada pelo bot).
// Uso: node scripts/e2e/setup-accounts.js   (servidor rodando; MySQL do .env)
const crypto = require('node:crypto');
const path = require('node:path');
const { root, credentialsFile, baseUrl, readCredentials, writeCredentials, login } = require('./lib');
const { pool } = require(path.join(root, 'src/config/database'));
const { TERMS_VERSION, PRIVACY_VERSION } = require(path.join(root, 'src/services/legal-documents.service'));

const USERNAMES = { a: 'TesteFusao', b: 'TesteBot' };
const DECK_NAMES = { a: 'E2E Fusão e Ritual', b: 'E2E Bot' };
// Polymerization, Flame Manipulator, Masaki the Legendary Swordsman, Turtle Oath, Crab Turtle
const FUSION_RITUAL_MAIN = [24094653, 34460851, 44287299, 76806714, 91782219];
const FLAME_SWORDSMAN = 45231177;

async function register(username) {
  const base = baseUrl();
  const password = crypto.randomBytes(12).toString('base64url');
  const res = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({
      username, email: `${username.toLowerCase()}@metaduel.local`, password,
      legalAccepted: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`cadastro de ${username} falhou: ${body.error || res.status}`);
  return { id: body.user.id, username, password };
}

// Reaproveita a conta salva se o login ainda funciona (banco pode ter sido recriado).
async function ensureAccount(saved, username) {
  if (saved) {
    try {
      const { user } = await login(saved);
      return { ...saved, id: user.id };
    } catch (error) {
      console.warn(`${error.message}; criando a conta de novo`);
    }
  }
  return register(username);
}

async function ensureCardsExist(ids) {
  const [rows] = await pool.query('SELECT id FROM cards WHERE id IN (?)', [ids]);
  const found = new Set(rows.map((r) => Number(r.id)));
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length) throw new Error(`cartas ausentes na tabela cards: ${missing.join(', ')}`);
}

// Recria o deck de mesmo nome (idempotente) e o deixa ativo, numa transação.
async function giveDeck(userId, name, main, extra = []) {
  const all = [...main.map(([id, q]) => [id, q, 'main']), ...extra.map(([id, q]) => [id, q, 'extra'])];
  const cn = await pool.getConnection();
  try {
    await cn.beginTransaction();
    for (const [id, q] of all) {
      await cn.query(
        'INSERT INTO user_cards (user_id, card_id, rarity, quantity) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE quantity=GREATEST(quantity,VALUES(quantity))',
        [userId, id, 'common', q],
      );
    }
    const [old] = await cn.query('SELECT id FROM decks WHERE user_id=? AND name=?', [userId, name]);
    for (const { id } of old) {
      await cn.query('DELETE FROM deck_cards WHERE deck_id=?', [id]);
      await cn.query('DELETE FROM decks WHERE id=?', [id]);
    }
    await cn.query('UPDATE decks SET is_active=0 WHERE user_id=?', [userId]);
    const [r] = await cn.query('INSERT INTO decks (user_id, name, is_active) VALUES (?,?,1)', [userId, name]);
    for (const [id, q, section] of all) {
      await cn.query('INSERT INTO deck_cards (deck_id, card_id, quantity, deck_section) VALUES (?,?,?,?)', [r.insertId, id, q, section]);
    }
    await cn.commit();
    return r.insertId;
  } catch (error) {
    await cn.rollback();
    throw error;
  } finally {
    cn.release();
  }
}

async function main() {
  const [fillerRows] = await pool.query(
    "SELECT id FROM cards WHERE card_type='Normal Monster' AND level_value BETWEEN 3 AND 4 ORDER BY id LIMIT 14",
  );
  const fillers = fillerRows.map((r) => Number(r.id));
  if (fillers.length < 14) throw new Error(`são necessários 14 Monstros Normais de nível 3-4; achei ${fillers.length}`);
  await ensureCardsExist([...FUSION_RITUAL_MAIN, FLAME_SWORDSMAN]);

  const saved = readCredentials() || {};
  const accounts = {
    a: await ensureAccount(saved.a, USERNAMES.a),
    b: await ensureAccount(saved.b, USERNAMES.b),
  };
  writeCredentials(accounts);

  // A: 5 cartas de Fusão/Ritual x3 (15) + 8 Normais x3 (24) + 1 Normal = 40; Extra: 3 Flame Swordsman
  const mainA = [...FUSION_RITUAL_MAIN.map((id) => [id, 3]), ...fillers.slice(0, 8).map((id) => [id, 3]), [fillers[8], 1]];
  accounts.a.deckId = await giveDeck(accounts.a.id, DECK_NAMES.a, mainA, [[FLAME_SWORDSMAN, 3]]);
  // B: 14 Normais x3 = 42
  accounts.b.deckId = await giveDeck(accounts.b.id, DECK_NAMES.b, fillers.map((id) => [id, 3]));
  writeCredentials(accounts);

  for (const key of ['a', 'b']) {
    const { id, username, deckId } = accounts[key];
    console.log(`conta ${key.toUpperCase()}: ${username} (id ${id}), deck ativo ${deckId}`);
  }
  console.log(`credenciais em ${path.relative(root, credentialsFile)} (ignorado pelo git)`);
}

main()
  .then(() => pool.end())
  .catch(async (error) => {
    console.error(error.message);
    await pool.end().catch(() => {});
    process.exitCode = 1;
  });
