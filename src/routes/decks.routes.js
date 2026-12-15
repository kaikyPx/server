const express = require('express');
const { pool } = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const { ensureGameCatalog } = require('../services/game-catalog.service');
const { createStarterCatalog } = require('../services/ygoprodeck.service');
const { countRequiredCopies, findInsufficientOwnership } = require('../game/collection.rules');
const { getPublicBanlist, getResolvedBanlistEntries, getCardBanlistInfo, describeCopyLimit, validateDeckCardLimits, getCardCopyIdentity } = require('../game/banlist');
const { ensureAdminBanlist } = require('../services/admin-banlist.service');
const { loadTournamentBanlist } = require('../services/tournament-banlist.service');
const { validateTournamentAttribute } = require('../game/tournament-attribute');
const { validateTournamentDeck } = require('../game/tournament-banlist');
const { sortDeckSections } = require('../game/deck-order');
const { featuredMonstersForDeck } = require('../game/deck-gallery.rules');
const { validAsset } = require('../game/cosmetics.catalog');
const router = express.Router();
router.use(async (_req,_res,next) => { try { await ensureAdminBanlist(); next(); } catch(error) { next(error); } });
router.use(requireAuth);

// Leitura compartilhada pela loja e pelo Deck Lab, sem executar reparos de decks.
router.get('/banlist', async (_req, res, next) => {
  try {
    const [cards] = await pool.execute('SELECT id, name FROM cards');
    res.set('Cache-Control', 'no-store');
    res.json({ ...getPublicBanlist(), resolvedEntries: getResolvedBanlistEntries(cards), copyIdentities: Object.fromEntries(cards.map(c => [c.id, getCardCopyIdentity(c.id, c.name)])) });
  } catch (error) { next(error); }
});

async function repairLegacyStarterDeck(userId) {
  // v0.8.0 issued a starter deck from arbitrary Effect Monsters. If that old Deck Inicial now
  // contains disabled cards, replace it once with 40 cards from the approved pool so existing
  // accounts can keep playing without deleting the user's old collection records.
  const refreshKey = 'starter_bundle_catalog_refresh_v081';
  const [deckRows] = await pool.execute(`SELECT d.id,
      COALESCE(SUM(CASE WHEN c.id IS NULL OR c.is_in_game=FALSE THEN dc.quantity ELSE 0 END),0) AS disabled_count
    FROM decks d LEFT JOIN deck_cards dc ON dc.deck_id=d.id LEFT JOIN cards c ON c.id=dc.card_id
    WHERE d.user_id=? AND d.name='Deck Inicial' GROUP BY d.id ORDER BY d.created_at DESC LIMIT 1`, [userId]);
  if (!deckRows.length || Number(deckRows[0].disabled_count) <= 0) return;
  const [claims] = await pool.execute('SELECT reward_key FROM user_reward_claims WHERE user_id=? AND reward_key=? LIMIT 1', [userId, refreshKey]);
  if (claims.length) return;

  // Enquanto o catálogo gradual tiver menos de 40 cartas, não tente reconstruir decks legados:
  // evita consultas inúteis e avisos repetidos no log durante a fase de validação.
  const [[catalogCount]] = await pool.execute('SELECT COUNT(*) AS amount FROM cards WHERE is_in_game=TRUE');
  if (Number(catalogCount.amount || 0) < 40) return;

  const cards = await createStarterCatalog(40);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute('SELECT id FROM users WHERE id=? FOR UPDATE', [userId]);
    const [priorRefresh] = await connection.execute('SELECT reward_key FROM user_reward_claims WHERE user_id=? AND reward_key=? FOR UPDATE', [userId, refreshKey]);
    if (priorRefresh.length) { await connection.rollback(); return; }
    const deckId = Number(deckRows[0].id);
    const [currentDeck] = await connection.execute('SELECT id FROM decks WHERE id=? AND user_id=? FOR UPDATE', [deckId, userId]);
    if (!currentDeck.length) { await connection.rollback(); return; }
    await connection.execute('UPDATE decks SET is_active=FALSE WHERE user_id=?', [userId]);
    await connection.execute('UPDATE decks SET is_active=TRUE WHERE id=? AND user_id=?', [deckId, userId]);
    await connection.execute('DELETE FROM deck_cards WHERE deck_id=?', [deckId]);
    for (const card of cards) {
      await connection.execute(`INSERT INTO user_cards (user_id, card_id, rarity, quantity)
        VALUES (?, ?, 'common', 1) ON DUPLICATE KEY UPDATE quantity=GREATEST(quantity, 1)`, [userId, card.id]);
      await connection.execute(`INSERT INTO deck_cards (deck_id, card_id, quantity, deck_section)
        VALUES (?, ?, 1, 'main')`, [deckId, card.id]);
    }
    await connection.execute('INSERT INTO user_reward_claims (user_id, reward_key) VALUES (?, ?)', [userId, refreshKey]);
    await connection.execute(`INSERT INTO user_economy_log (user_id, action_type, coin_delta, quantity, details)
      VALUES (?, 'starter_catalog_refresh', 0, ?, ?)`, [userId, cards.length, JSON.stringify({ deckId, cards: cards.map(card => card.id) })]);
    await connection.commit();
    console.log(`Deck Inicial legado atualizado para o usuário ${userId} com ${cards.length} cartas aprovadas.`);
  } catch (error) {
    try { await connection.rollback(); } catch (_rollbackError) {}
    throw error;
  } finally { connection.release(); }
}

async function isDeckPlayable(executor, userId, deckId) {
  const [rows] = await executor.execute(`SELECT dc.card_id, dc.quantity, dc.deck_section,
      c.name, c.card_type, c.frame_type, c.is_in_game,
      COALESCE((SELECT SUM(uc.quantity) FROM user_cards uc
        WHERE uc.user_id=? AND uc.card_id=dc.card_id),0) AS owned_quantity
    FROM deck_cards dc LEFT JOIN cards c ON c.id=dc.card_id
    WHERE dc.deck_id=? ORDER BY dc.deck_section, c.name`, [userId, deckId]);
  if (!rows.length) return false;

  const totalsByCard = new Map();
  const namesByCard = new Map();
  let mainCount = 0;
  let extraCount = 0;
  let sideCount = 0;
  for (const row of rows) {
    const cardId = Number(row.card_id);
    const quantity = Number(row.quantity || 0);
    const section = String(row.deck_section || 'main');
    const type = `${row.card_type || ''} ${row.frame_type || ''}`;
    const isExtraCard = /(fusion|synchro|xyz|link)/i.test(type);
    if (!row.name || Number(row.is_in_game) !== 1 || quantity < 1
      || Number(row.owned_quantity || 0) < quantity) return false;
    if (section === 'main') {
      mainCount += quantity;
      if (isExtraCard) return false;
    } else if (section === 'extra') {
      extraCount += quantity;
      if (!isExtraCard) return false;
    } else if (section === 'side') {
      sideCount += quantity;
    } else return false;
    totalsByCard.set(cardId, (totalsByCard.get(cardId) || 0) + quantity);
    namesByCard.set(cardId, row.name);
  }
  if (mainCount < 40 || mainCount > 60 || extraCount > 15 || sideCount > 15) return false;
  return validateDeckCardLimits(totalsByCard, namesByCard).ok;
}

async function findPlayableDeck(executor, userId, deckRows) {
  for (const deck of deckRows) {
    if (await isDeckPlayable(executor, userId, Number(deck.id))) return deck;
  }
  return null;
}

async function ensureActiveStarterDeck(userId) {
  // Caminho rápido: não cria nada se a conta já possui um deck ativo e utilizável.
  const [initialDeckRows] = await pool.execute(
    'SELECT id, name, is_active, created_at FROM decks WHERE user_id=? ORDER BY is_active DESC, created_at DESC', [userId]
  );
  const initialPlayableDeck = await findPlayableDeck(pool, userId, initialDeckRows);
  if (initialPlayableDeck?.is_active) return;

  // Novas contas (v0.16.41) escolhem um único deck no cadastro. Se o jogador
  // excluir esse deck, não pode ganhar outro automaticamente pela rota legada.
  if (!initialPlayableDeck) {
    const [selectedStarter] = await pool.execute(
      'SELECT reward_key FROM user_reward_claims WHERE user_id=? AND reward_key IN (?,?) LIMIT 1',
      [userId, 'starter_choice_01641', 'starter_choice_pending_01642']
    );
    if (selectedStarter.length) return;
  }
  // A composição é preparada fora da transação quando realmente não há um deck utilizável.
  // A transação bloqueia o usuário e revalida a situação para evitar decks duplicados em logins simultâneos.
  let preparedStarterCards = initialPlayableDeck ? null : await createStarterCatalog(40);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [users] = await connection.execute('SELECT id FROM users WHERE id=? FOR UPDATE', [userId]);
    if (!users.length) { await connection.rollback(); return; }
    const [deckRows] = await connection.execute(
      'SELECT id, name, is_active, created_at FROM decks WHERE user_id=? ORDER BY is_active DESC, created_at DESC FOR UPDATE', [userId]
    );
    const playableDeck = await findPlayableDeck(connection, userId, deckRows);
    if (playableDeck) {
      await connection.execute('UPDATE decks SET is_active=FALSE WHERE user_id=?', [userId]);
      await connection.execute('UPDATE decks SET is_active=TRUE WHERE id=? AND user_id=?', [Number(playableDeck.id), userId]);
      await connection.commit();
      return;
    }

    const [chosenStarter] = await connection.execute(
      'SELECT reward_key FROM user_reward_claims WHERE user_id=? AND reward_key IN (?,?) FOR UPDATE',
      [userId, 'starter_choice_01641', 'starter_choice_pending_01642']
    );
    if (chosenStarter.length) { await connection.commit(); return; }

    const cards = preparedStarterCards || await createStarterCatalog(40);
    await connection.execute('UPDATE decks SET is_active=FALSE WHERE user_id=?', [userId]);
    const [createdDeck] = await connection.execute(
      'INSERT INTO decks (user_id, name, is_active) VALUES (?, ?, TRUE)', [userId, 'Deck Inicial']
    );
    const deckId = Number(createdDeck.insertId);
    for (const card of cards) {
      // Não duplica uma carta que já esteja na coleção; apenas garante a cópia exigida pelo deck.
      await connection.execute(`INSERT INTO user_cards (user_id, card_id, rarity, quantity)
        VALUES (?, ?, 'common', 1) ON DUPLICATE KEY UPDATE quantity=GREATEST(quantity, 1)`, [userId, card.id]);
      await connection.execute(`INSERT INTO deck_cards (deck_id, card_id, quantity, deck_section)
        VALUES (?, ?, 1, 'main')`, [deckId, card.id]);
    }
    const [claims] = await connection.execute(
      'SELECT reward_key FROM user_reward_claims WHERE user_id=? AND reward_key=? FOR UPDATE', [userId, 'starter_bundle']
    );
    if (!claims.length) {
      await connection.execute('INSERT INTO user_reward_claims (user_id, reward_key) VALUES (?, ?)', [userId, 'starter_bundle']);
      await connection.execute(`INSERT INTO user_economy_log (user_id, action_type, coin_delta, quantity, details)
        VALUES (?, 'starter_bundle_claim', 0, ?, ?)`, [userId, cards.length,
        JSON.stringify({ deckId, cards: cards.map(card => card.id), automatic: true })]);
    }
    await connection.commit();
    console.log(`Deck Inicial criado e ativado automaticamente para o usuário ${userId} (${cards.length} cartas).`);
  } catch (error) {
    try { await connection.rollback(); } catch (_rollbackError) {}
    throw error;
  } finally { connection.release(); }
}

router.use(async (req, _res, next) => {
  try {
    await ensureGameCatalog();
    try { await repairLegacyStarterDeck(req.user.id); }
    catch (error) { console.warn('Não foi possível atualizar automaticamente o Deck Inicial legado:', error.message); }
    // O primeiro carregamento da lista acontece logo após cadastro/login. Garante ali um
    // deck inicial ativo sem exigir que o jogador resgate manualmente o pacote inicial.
    if (req.method === 'GET' && req.path === '/') {
      try { await ensureActiveStarterDeck(req.user.id); }
      catch (error) { console.warn('Não foi possível preparar um deck inicial ativo:', error.message); }
    }
    next();
  } catch (error) { next(error); }
});

function normalizeSection(section) {
  return { main: 'main', extra: 'extra', side: 'side' }[section] || null;
}


function validateDeckPayload(body) {
  const tournamentFormat = body.tournamentId != null;
  const name = String(body.name || '').trim();
  if (!name || name.length > 80) return { error: 'O nome do deck deve ter entre 1 e 80 caracteres.' };
  const source = body.cards || {};
  const cards = [];
  const bySectionAndCard = new Map();
  for (const section of ['main', 'extra', 'side']) {
    const items = source[section] || [];
    if (!Array.isArray(items)) return { error: `A seção ${section} deve ser uma lista.` };
    for (const item of items) {
      const cardId = Number(item.cardId);
      const quantity = Number(item.quantity || 1);
      if (!Number.isSafeInteger(cardId) || cardId <= 0 || !Number.isInteger(quantity) || quantity < 1 || quantity > 3) {
        return { error: 'Carta ou quantidade inválida. Cada entrada deve ter ID válido e quantidade de 1 a 3.' };
      }
      const cardRule = getCardBanlistInfo(cardId);
      if (!tournamentFormat && cardRule.status === 'forbidden') return { error: describeCopyLimit(cardRule) };
      const key = `${section}:${cardId}`;
      const existing = bySectionAndCard.get(key) || { cardId, quantity: 0, section };
      existing.quantity += quantity;
      if (!tournamentFormat && existing.quantity > cardRule.maxCopies) return { error: describeCopyLimit(cardRule) };
      bySectionAndCard.set(key, existing);
    }
  }
  for (const item of bySectionAndCard.values()) cards.push(item);
  const totalsByCard = new Map();
  const totalsBySection = { main: 0, extra: 0, side: 0 };
  for (const card of cards) {
    totalsByCard.set(card.cardId, (totalsByCard.get(card.cardId) || 0) + card.quantity);
    totalsBySection[card.section] += card.quantity;
  }
  const copyValidation = validateDeckCardLimits(totalsByCard);
  if (!tournamentFormat && !copyValidation.ok) return { error: copyValidation.error };
  if (totalsBySection.main > 60) return { error: 'O Main Deck não pode passar de 60 cartas.' };
  if (totalsBySection.extra > 15) return { error: 'O Extra Deck não pode passar de 15 cartas.' };
  if (totalsBySection.side > 15) return { error: 'O Side Deck não pode passar de 15 cartas.' };
  return { value: { name, cards, totalsBySection } };
}

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.execute(`SELECT d.id, d.name, d.is_active, d.created_at,
      COALESCE(SUM(CASE WHEN dc.deck_section='main' AND c.is_in_game=TRUE THEN dc.quantity ELSE 0 END),0) AS main_count,
      COALESCE(SUM(CASE WHEN dc.deck_section='extra' AND c.is_in_game=TRUE THEN dc.quantity ELSE 0 END),0) AS extra_count,
      COALESCE(SUM(CASE WHEN dc.deck_section='side' AND c.is_in_game=TRUE THEN dc.quantity ELSE 0 END),0) AS side_count,
      COALESCE(SUM(CASE WHEN dc.card_id IS NOT NULL AND (c.id IS NULL OR c.is_in_game=FALSE) THEN dc.quantity ELSE 0 END),0) AS disabled_count
      FROM decks d LEFT JOIN deck_cards dc ON dc.deck_id=d.id LEFT JOIN cards c ON c.id=dc.card_id WHERE d.user_id=?
      GROUP BY d.id ORDER BY d.created_at DESC`, [req.user.id]);
    // Uma consulta única para as três artes do deck box de cada deck (sem N requisições HTTP).
    const [monsterRows] = rows.length ? await pool.execute(`SELECT dc.deck_id, c.id, c.name, c.card_type,
      c.image_url, c.atk, c.level_value, dc.quantity
      FROM decks d JOIN deck_cards dc ON dc.deck_id=d.id JOIN cards c ON c.id=dc.card_id
      WHERE d.user_id=? AND dc.deck_section IN ('main','extra')
        AND c.is_in_game=TRUE AND c.card_type LIKE '%Monster%'`, [req.user.id]) : [[]];
    // A aparência é individual por deck. A arte deve corresponder à chave gravada,
    // nunca à Deckbox global equipada em outra aba.
    const [deckBoxRows] = rows.length ? await pool.execute(`SELECT dc.deck_id, dc.deckbox_key,
      c.image_url AS deckbox_image_url, c.name AS deckbox_name
      FROM game_deck_cosmetic_equipment dc
      LEFT JOIN game_cosmetic_catalog c ON c.item_key=dc.deckbox_key AND c.type='deckbox'
      WHERE dc.user_id=?`,[req.user.id]) : [[]];
    const deckBoxes=new Map(deckBoxRows.map(row=>[Number(row.deck_id),row]));
    res.json({ data: rows.map(r => ({ id: Number(r.id), name: r.name, isActive: Boolean(r.is_active),
      deckboxKey:deckBoxes.get(Number(r.id))?.deckbox_key||null,
      deckboxImageUrl:validAsset(deckBoxes.get(Number(r.id))?.deckbox_image_url)?deckBoxes.get(Number(r.id)).deckbox_image_url:null,
      deckboxName:deckBoxes.get(Number(r.id))?.deckbox_name||null,
      deckboxCustomized:Boolean(deckBoxes.get(Number(r.id))?.deckbox_key),
      mainCount: Number(r.main_count), extraCount: Number(r.extra_count), sideCount: Number(r.side_count), disabledCount: Number(r.disabled_count || 0), createdAt: r.created_at,
      featuredMonsters: featuredMonstersForDeck(monsterRows, r.id) })) });
  } catch (error) { next(error); }
});

router.post('/', async (req, res, next) => {
  try {
    const name = String(req.body.name || 'Novo deck').trim().slice(0, 80) || 'Novo deck';
    const [result] = await pool.execute('INSERT INTO decks (user_id, name) VALUES (?, ?)', [req.user.id, name]);
    res.status(201).json({ deck: { id: Number(result.insertId), name, mainCount: 0, extraCount: 0, sideCount: 0 } });
  } catch (error) { next(error); }
});

async function findExistingStarterDeck(userId) {
  const [rows] = await pool.execute(`SELECT d.id, d.name, d.is_active,
    COALESCE(SUM(CASE WHEN dc.deck_section='main' AND c.is_in_game=TRUE THEN dc.quantity ELSE 0 END),0) AS main_count,
    COALESCE(SUM(CASE WHEN dc.deck_section='extra' AND c.is_in_game=TRUE THEN dc.quantity ELSE 0 END),0) AS extra_count,
    COALESCE(SUM(CASE WHEN dc.deck_section='side' AND c.is_in_game=TRUE THEN dc.quantity ELSE 0 END),0) AS side_count
    FROM decks d LEFT JOIN deck_cards dc ON dc.deck_id=d.id LEFT JOIN cards c ON c.id=dc.card_id
    WHERE d.user_id=? AND d.name='Deck Inicial'
    GROUP BY d.id ORDER BY d.created_at DESC LIMIT 1`, [userId]);
  if (!rows.length) return null;
  const row = rows[0];
  return { id: Number(row.id), name: row.name, isActive: Boolean(row.is_active),
    mainCount: Number(row.main_count), extraCount: Number(row.extra_count), sideCount: Number(row.side_count) };
}

router.post('/starter', async (req, res, next) => {
  let connection;
  try {
    const [pendingStarter] = await pool.execute(
      'SELECT reward_key FROM user_reward_claims WHERE user_id=? AND reward_key=? LIMIT 1',
      [req.user.id, 'starter_choice_pending_01642']
    );
    if(pendingStarter.length)return res.status(409).json({error:'Escolha seu deck inicial no modal da página inicial.'});
    // Evita chamadas externas desnecessárias se a recompensa já tiver sido resgatada.
    // A verificação é repetida sob bloqueio dentro da transação para cobrir pedidos simultâneos.
    const [priorClaims] = await pool.execute(
      'SELECT reward_key FROM user_reward_claims WHERE user_id=? AND reward_key=? LIMIT 1',
      [req.user.id, 'starter_bundle']
    );
    if (priorClaims.length) {
      const existingDeck = await findExistingStarterDeck(req.user.id);
      return res.json({ ok: true, alreadyClaimed: true, deck: existingDeck,
        message: existingDeck
          ? 'O deck inicial já foi resgatado. Seus decks salvos foram carregados.'
          : 'O pacote inicial já foi resgatado. Crie um novo deck no construtor para continuar.' });
    }
    // Resgate de uma única vez: cartas são concedidas à coleção, e o deck usa exatamente essas cartas.
    const cards = await createStarterCatalog(40);
    connection = await pool.getConnection();
    await connection.beginTransaction();
    await connection.execute('SELECT id FROM users WHERE id=? FOR UPDATE', [req.user.id]);
    const [pendingClaims] = await connection.execute(
      'SELECT reward_key FROM user_reward_claims WHERE user_id=? AND reward_key=? FOR UPDATE',
      [req.user.id, 'starter_choice_pending_01642']);
    if(pendingClaims.length){await connection.rollback();return res.status(409).json({error:'Escolha seu deck inicial na página inicial.'});}
    const [claims] = await connection.execute('SELECT reward_key FROM user_reward_claims WHERE user_id=? AND reward_key=? FOR UPDATE', [req.user.id, 'starter_bundle']);
    if (claims.length) {
      await connection.rollback();
      const existingDeck = await findExistingStarterDeck(req.user.id);
      return res.json({ ok: true, alreadyClaimed: true, deck: existingDeck,
        message: existingDeck
          ? 'O deck inicial já foi resgatado. Seus decks salvos foram carregados.'
          : 'O pacote inicial já foi resgatado. Crie um novo deck no construtor para continuar.' });
    }
    await connection.execute('INSERT INTO user_reward_claims (user_id, reward_key) VALUES (?, ?)', [req.user.id, 'starter_bundle']);
    await connection.execute('UPDATE decks SET is_active=FALSE WHERE user_id=?', [req.user.id]);
    const [result] = await connection.execute('INSERT INTO decks (user_id, name, is_active) VALUES (?, ?, TRUE)', [req.user.id, 'Deck Inicial']);
    const deckId = Number(result.insertId);
    for (const card of cards) {
      await connection.execute(`INSERT INTO user_cards (user_id, card_id, rarity, quantity) VALUES (?, ?, 'common', 1)
        ON DUPLICATE KEY UPDATE quantity=quantity+1`, [req.user.id, card.id]);
      await connection.execute('INSERT INTO deck_cards (deck_id, card_id, quantity, deck_section) VALUES (?, ?, 1, \'main\')', [deckId, card.id]);
    }
    await connection.execute(`INSERT INTO user_economy_log (user_id, action_type, coin_delta, quantity, details)
      VALUES (?, 'starter_bundle_claim', 0, ?, ?)`, [req.user.id, cards.length, JSON.stringify({ deckId, cards: cards.map(card => card.id) })]);
    await connection.commit();
    res.status(201).json({ deck: { id: deckId, name: 'Deck Inicial', mainCount: cards.length, extraCount: 0, sideCount: 0 },
      message: 'Deck inicial resgatado. As 40 cartas foram adicionadas à sua coleção.' });
  } catch (error) {
    if (connection) { try { await connection.rollback(); } catch (_rollbackError) {} }
    next(error);
  } finally { if (connection) connection.release(); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const deckId = Number(req.params.id);
    if (!Number.isSafeInteger(deckId) || deckId <= 0) return res.status(400).json({ error: 'ID do deck inválido.' });
    const [decks] = await pool.execute('SELECT id, name, is_active FROM decks WHERE id=? AND user_id=?', [deckId, req.user.id]);
    if (!decks.length) return res.status(404).json({ error: 'Deck não encontrado.' });
    const [rows] = await pool.execute(`SELECT dc.card_id, dc.quantity, dc.deck_section,
      c.name, c.card_type, c.frame_type, c.description, c.atk, c.def, c.level_value, c.race,
      c.attribute_value, c.archetype, c.image_url, c.source_url
      FROM deck_cards dc JOIN cards c ON c.id=dc.card_id WHERE dc.deck_id=? AND c.is_in_game=TRUE ORDER BY c.name`, [deckId]);
    const output = { main: [], extra: [], side: [] };
    for (const row of rows) {
      const section = normalizeSection(row.deck_section);
      for (let i = 0; i < Number(row.quantity); i++) output[section].push({
        id: Number(row.card_id), name: row.name, copyIdentity: getCardCopyIdentity(row.card_id, row.name), type: row.card_type, frameType: row.frame_type,
        description: row.description, atk: row.atk, def: row.def, level: row.level_value,
        race: row.race, attribute: row.attribute_value, archetype: row.archetype,
        imageUrl: row.image_url, sourceUrl: row.source_url
      });
    }
    res.json({ deck: { id: Number(decks[0].id), name: decks[0].name, isActive: Boolean(decks[0].is_active), cards: sortDeckSections(output) } });
  } catch (error) { next(error); }
});

router.put('/:id', async (req, res, next) => {
  const deckId = Number(req.params.id);
  if (!Number.isSafeInteger(deckId) || deckId <= 0) return res.status(400).json({ error: 'ID do deck inválido.' });
  const validated = validateDeckPayload(req.body);
  if (validated.error) return res.status(400).json({ error: validated.error });
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [decks] = await connection.execute('SELECT id FROM decks WHERE id=? AND user_id=? FOR UPDATE', [deckId, req.user.id]);
    if (!decks.length) { await connection.rollback(); return res.status(404).json({ error: 'Deck não encontrado.' }); }
    const { name, cards } = validated.value;
    const ids = [...new Set(cards.map(c => c.cardId))];
    if (ids.length) {
      const placeholders = ids.map(() => '?').join(',');
      const [found] = await connection.query(`SELECT id, name, card_type, attribute_value, is_in_game FROM cards WHERE id IN (${placeholders})`, ids);
      const foundIds = new Set(found.map(r => Number(r.id)));
      const missing = ids.filter(id => !foundIds.has(id));
      if (missing.length) { await connection.rollback(); return res.status(400).json({ error: 'Algumas cartas ainda não estão salvas no catálogo. Pesquise-as novamente antes de adicionar ao deck.' }); }
      const outOfGame = found.filter(row => !Boolean(row.is_in_game));
      if (outOfGame.length) {
        await connection.rollback();
        return res.status(400).json({ error: 'Este deck contém cartas fora do pool atual do MetaDuel. Substitua as cartas desativadas pelo catálogo oficial do jogo.' });
      }
      const cardTypes = new Map(found.map(row => [Number(row.id), String(row.card_type || '').toLowerCase()]));
      // O limite de cópias é por identidade/nome canônico, não por ID de arte/
      // impressão. Agrupa todas as versões do mesmo nome entre Main/Extra/Side.
      const totalsByCard = new Map();
      for (const card of cards) totalsByCard.set(card.cardId, (totalsByCard.get(card.cardId) || 0) + card.quantity);
      const namesByCard = new Map(found.map(row => [Number(row.id), row.name]));
      const formatId = req.body?.tournamentId == null ? null : Number(req.body.tournamentId);
      if (formatId != null && (!Number.isSafeInteger(formatId) || formatId <= 0)) {
        await connection.rollback(); return res.status(400).json({ error: 'Torneio inválido para salvar deck.' });
      }
      if (formatId != null) {
        const [eligible] = await connection.execute("SELECT id FROM tournaments WHERE id=? AND status='scheduled' AND starts_at>UTC_TIMESTAMP()", [formatId]);
        if (!eligible.length) { await connection.rollback(); return res.status(400).json({ error: 'Torneio indisponível para editar o deck.' }); }
      }
      const customRules = formatId == null ? null : await loadTournamentBanlist(connection, formatId);
      validateTournamentAttribute(found, customRules?.requiredAttribute);
      const identityValidation = customRules ? validateTournamentDeck(totalsByCard, namesByCard, customRules) : validateDeckCardLimits(totalsByCard, namesByCard);
      if (!identityValidation.ok) {
        await connection.rollback();
        return res.status(400).json({ error: identityValidation.error });
      }
      const requiredByCard = countRequiredCopies(cards);
      const [ownedRows] = await connection.query(
        `SELECT card_id, SUM(quantity) AS owned_quantity FROM user_cards WHERE user_id=? AND card_id IN (${placeholders}) GROUP BY card_id`,
        [req.user.id, ...ids]
      );
      const ownedByCard = new Map(ownedRows.map(row => [Number(row.card_id), Number(row.owned_quantity)]));
      const names = new Map(found.map(row => [Number(row.id), row.name]));
      const insufficient = findInsufficientOwnership(requiredByCard, ownedByCard, names);
      if (insufficient) {
        await connection.rollback();
        return res.status(400).json({ error: `Você possui ${insufficient.owned} cópia(s) de ${insufficient.name}, mas o deck exige ${insufficient.required}. Obtenha mais cópias na loja ou abra packs.` });
      }
      for (const card of cards) {
        const isExtraDeckCard = /(fusion|synchro|xyz|link monster)/i.test(cardTypes.get(card.cardId) || '');
        if (card.section === 'extra' && !isExtraDeckCard) {
          await connection.rollback();
          return res.status(400).json({ error: 'O Extra Deck aceita somente cartas de Fusão, Sincro, Xyz e Link neste protótipo.' });
        }
        if (card.section === 'main' && isExtraDeckCard) {
          await connection.rollback();
          return res.status(400).json({ error: 'Cartas de Fusão, Sincro, Xyz e Link devem ficar no Extra Deck.' });
        }
      }
    }
    await connection.execute('DELETE FROM deck_cards WHERE deck_id=?', [deckId]);
    for (const card of cards) {
      await connection.execute('INSERT INTO deck_cards (deck_id, card_id, quantity, deck_section) VALUES (?, ?, ?, ?)',
        [deckId, card.cardId, card.quantity, card.section]);
    }
    await connection.execute('UPDATE decks SET name=? WHERE id=?', [name, deckId]);
    await connection.commit();
    res.json({ ok: true, deck: { id: deckId, name, totalCards: cards.reduce((sum, c) => sum + c.quantity, 0) } });
  } catch (error) {
    if (connection) { try { await connection.rollback(); } catch (_rollbackError) {} }
    if (error.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Há uma combinação de cartas duplicada inválida no deck.' });
    next(error);
  } finally { if (connection) connection.release(); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const deckId = Number(req.params.id);
    const [result] = await pool.execute('DELETE FROM decks WHERE id=? AND user_id=?', [deckId, req.user.id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Deck não encontrado.' });
    res.json({ ok: true });
  } catch (error) { next(error); }
});

router.post('/:id/activate', async (req, res, next) => {
  const deckId = Number(req.params.id);
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.execute('SELECT id FROM decks WHERE id=? AND user_id=? FOR UPDATE', [deckId, req.user.id]);
    if (!rows.length) { await connection.rollback(); return res.status(404).json({ error: 'Deck não encontrado.' }); }
    // Também valida decks antigos já salvos antes de permitir ativá-los pelo endpoint.
    const [deckCards] = await connection.execute(`SELECT dc.card_id, SUM(dc.quantity) AS quantity, c.name
      FROM deck_cards dc LEFT JOIN cards c ON c.id=dc.card_id
      WHERE dc.deck_id=? GROUP BY dc.card_id, c.name`, [deckId]);
    const totalsByCard = new Map(deckCards.map(card => [Number(card.card_id), Number(card.quantity || 0)]));
    const namesByCard = new Map(deckCards.map(card => [Number(card.card_id), card.name || '']));
    const copyValidation = validateDeckCardLimits(totalsByCard, namesByCard);
    if (!copyValidation.ok) {
      await connection.rollback();
      return res.status(400).json({ error: `Não é possível ativar este deck: ${copyValidation.error} Abra o Deck Lab e ajuste as cópias.` });
    }
    await connection.execute('UPDATE decks SET is_active=FALSE WHERE user_id=?', [req.user.id]);
    await connection.execute('UPDATE decks SET is_active=TRUE WHERE id=? AND user_id=?', [deckId, req.user.id]);
    await connection.commit();
    res.json({ ok: true, activeDeckId: deckId });
  } catch (error) { if (connection) { try { await connection.rollback(); } catch (_rollbackError) {} } next(error); }
  finally { if (connection) connection.release(); }
});

module.exports = router;
