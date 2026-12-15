// Interface administrativa: nunca autoriza edição pela interface sem validação no servidor.
'use strict';
const {cardSearchPredicate}=require('../services/card-search.service');
const express = require('express');
const { pool } = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const { isAllowedAdminWriteOrigin } = require('../middleware/admin-origin');
const { ensureRarityOverrides, isRarityAdmin } = require('../services/card-rarity-admin.service');
const { RARITIES, isValidRarity, STORE_RARITY_SQL } = require('../game/card-rarity-editor');
const router = express.Router();
router.use(requireAuth);
router.get('/access', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ canEdit: isRarityAdmin(req.user.id) });
});
router.use((req, res, next) => {
  if (!isRarityAdmin(req.user.id)) return res.status(403).json({ error: 'Somente o administrador configurado pode alterar raridades.' });
  res.set('Cache-Control', 'private, no-store');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !isAllowedAdminWriteOrigin(req)) {
    return res.status(403).json({ error: 'Origem não autorizada para operações administrativas. Verifique CLIENT_ORIGIN no .env.' });
  }
  next();
});
router.use(async (_req, _res, next) => {
  try { await ensureRarityOverrides(); next(); } catch (error) { next(error); }
});
router.get('/cards', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const page = Number(req.query.page || 1);
    if (q.length > 100 || !Number.isSafeInteger(page) || page < 1 || page > 100000) return res.status(400).json({ error: 'Busca ou página inválida.' });
    const limit = 36;
    const match = await cardSearchPredicate(q);
    const where = `c.is_in_game=TRUE AND ${match.sql}`;
    const search = match.params;
    const [rows] = await pool.execute(`SELECT c.id, c.name, c.image_url, c.card_type, o.rarity AS selected_rarity,
      ${STORE_RARITY_SQL} AS rarity,
      COALESCE((SELECT pc.rarity FROM card_pack_cards pc JOIN card_packs p ON p.id=pc.pack_id AND p.price_currency='coins'
        WHERE pc.card_id=c.id AND pc.weight>0 ORDER BY FIELD(pc.rarity,'secret rare','ultra rare','super rare','rare','common') LIMIT 1), 'common') AS default_rarity
      FROM cards c LEFT JOIN card_rarity_overrides o ON o.card_id=c.id
      WHERE ${where} ORDER BY c.name,c.id LIMIT ? OFFSET ?`, [...search, limit, (page-1)*limit]);
    const [[count]] = await pool.execute(`SELECT COUNT(*) AS total FROM cards c WHERE ${where}`, search);
    res.set('Cache-Control', 'no-store');
    res.json({ data: rows.map(row => ({ id: Number(row.id), name: row.name, imageUrl: row.image_url, type: row.card_type,
      rarity: row.rarity, defaultRarity: row.default_rarity, customized: row.selected_rarity != null })),
      page, limit, total: Number(count.total), rarities: RARITIES });
  } catch (error) { next(error); }
});
router.put('/cards/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id), rarity = req.body?.rarity;
    if (!Number.isSafeInteger(id) || id <= 0 || !isValidRarity(rarity)) return res.status(400).json({ error: 'Carta ou raridade inválida.' });
    const [cards] = await pool.execute('SELECT id FROM cards WHERE id=? AND is_in_game=TRUE LIMIT 1', [id]);
    if (!cards.length) return res.status(404).json({ error: 'Carta não habilitada.' });
    await pool.execute(`INSERT INTO card_rarity_overrides (card_id,rarity,changed_by) VALUES (?,?,?)
      ON DUPLICATE KEY UPDATE rarity=VALUES(rarity),changed_by=VALUES(changed_by)`, [id, rarity, req.user.id]);
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, id, rarity });
  } catch (error) { next(error); }
});
router.delete('/cards/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: 'Carta inválida.' });
    await pool.execute('DELETE FROM card_rarity_overrides WHERE card_id=?', [id]);
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, id, restored: true });
  } catch (error) { next(error); }
});
router.put('/batch', async (req, res, next) => {
  const ids = req.body?.ids;
  const rarity = req.body?.rarity;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 36 || new Set(ids).size !== ids.length ||
      !ids.every(id => Number.isSafeInteger(id) && id > 0) || !isValidRarity(rarity)) {
    return res.status(400).json({ error: 'Selecione de 1 a 36 cartas válidas e uma raridade.' });
  }
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
    const placeholders = ids.map(() => '?').join(',');
    const [cards] = await conn.execute(`SELECT id FROM cards WHERE is_in_game=TRUE AND id IN (${placeholders})`, ids);
    if (cards.length !== ids.length) { await conn.rollback(); return res.status(404).json({ error: 'Alguma carta não está habilitada.' }); }
    for (const id of ids) await conn.execute(`INSERT INTO card_rarity_overrides(card_id,rarity,changed_by) VALUES (?,?,?)
      ON DUPLICATE KEY UPDATE rarity=VALUES(rarity),changed_by=VALUES(changed_by)`, [id,rarity,req.user.id]);
    await conn.commit();
    res.json({ ok: true, updated: ids.length, rarity });
  } catch (error) { if (conn) { try { await conn.rollback(); } catch (_) {} } next(error); }
  finally { if (conn) conn.release(); }
});
module.exports = router;
