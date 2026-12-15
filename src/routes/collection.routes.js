const express = require('express');
const { pool } = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const { ensureGameCatalog } = require('../services/game-catalog.service');
const resale = require('../services/card-diamond-resale.service');

const router = express.Router();
router.use(requireAuth);
router.use(async (_req, _res, next) => {
  try { await ensureGameCatalog(); next(); } catch (error) { next(error); }
});

router.get('/', async (req, res, next) => {
  try {
    const [[user]] = await pool.execute('SELECT coins, diamonds FROM users WHERE id=? LIMIT 1', [req.user.id]);
    if (!user) return res.status(404).json({ error: 'Conta não encontrada.' });
    const [rows] = await pool.execute(`SELECT uc.card_id, uc.rarity, uc.quantity,
      c.name, c.card_type, c.frame_type, c.description, c.atk, c.def, c.level_value,
      c.race, c.attribute_value, c.archetype, c.first_tcg_date, c.image_url, c.source_url
      FROM user_cards uc JOIN cards c ON c.id=uc.card_id
      WHERE uc.user_id=? AND uc.quantity>0 AND c.is_in_game=TRUE ORDER BY c.name, uc.rarity`, [req.user.id]);
    const [deckUsageRows] = await pool.execute(`SELECT usage_by_deck.card_id, MAX(usage_by_deck.required_qty) AS required_qty
      FROM (SELECT dc.card_id, d.id AS deck_id, SUM(dc.quantity) AS required_qty
        FROM decks d JOIN deck_cards dc ON dc.deck_id=d.id
        WHERE d.user_id=? GROUP BY dc.card_id, d.id) usage_by_deck
      GROUP BY usage_by_deck.card_id`, [req.user.id]);
    const deckUsage = new Map(deckUsageRows.map(row => [Number(row.card_id), Number(row.required_qty || 0)]));
    const origins = await resale.loadDiamondLots(pool,req.user.id);
    const cards = rows.map(row => ({
      diamondResaleLots: resale.resaleQuote(resale.eligibleLots(origins,Number(row.card_id),row.rarity,Number(row.quantity))),
      id: Number(row.card_id), rarity: row.rarity, quantity: Number(row.quantity),
      requiredCopies: Number(deckUsage.get(Number(row.card_id)) || 0),
      name: row.name, type: row.card_type, frameType: row.frame_type, description: row.description,
      atk: row.atk, def: row.def, level: row.level_value, race: row.race,
      attribute: row.attribute_value, archetype: row.archetype, imageUrl: row.image_url, imageLarge: row.image_url, sourceUrl: row.source_url,
      releaseDate: row.first_tcg_date ? (row.first_tcg_date instanceof Date ? row.first_tcg_date.toISOString().slice(0, 10) : String(row.first_tcg_date).slice(0, 10)) : null,
      supportsEffect: true,
      supportedEffectDescription: null
    }));
    const [[catalogRow]] = await pool.execute('SELECT COUNT(*) AS amount FROM cards WHERE is_in_game=TRUE');
    res.json({ wallet: { coins: Number(user.coins), diamonds: Number(user.diamonds || 0) }, totalUniqueVariants: cards.length,
      totalCards: cards.reduce((sum, card) => sum + card.quantity, 0),
      totalInGame: Number(catalogRow.amount || 0), cards });
  } catch (error) { next(error); }
});

module.exports = router;
