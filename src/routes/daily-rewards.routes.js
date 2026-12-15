'use strict';

const express = require('express');
const { pool } = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const { weightedPick } = require('../game/shop.rules');
const { ensureStoreCatalog } = require('../services/shop.service');
const { ensureAdminBanlist } = require('../services/admin-banlist.service');
const { SALE_ENABLED_LOCKED_SQL } = require('../services/shop-single-sale.service');
const { filterBoosterEligibleCards } = require('../game/booster-banlist-policy');
const { DAYS_PER_CYCLE, rewardForDay, rewardCalendar, nextRewardDay, dayKey } = require('../game/daily-login-rewards');
const rewardAdmin = require('../services/mission-rewards.service');
const {addRewardVisuals}=require('../services/mission-reward-visuals.service');

const router = express.Router();
router.use(requireAuth);
router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

function statusFromProgress(row, today, calendar = rewardCalendar()) {
  const lastDay = Number(row?.last_day || 0);
  const lastClaimDate = row?.lastClaimDate || null;
  const claimedToday = lastClaimDate === today;
  const upcomingDay = nextRewardDay(lastDay);
  return {
    today,
    timeZone: 'America/Fortaleza',
    cycleLength: DAYS_PER_CYCLE,
    claimedToday,
    lastClaimDate,
    lastClaimedDay: lastDay,
    nextDay: upcomingDay,
    cycle: Number(row?.cycles_completed || 0) + 1,
    reward: calendar[upcomingDay - 1],
    calendar
  };
}

const PROGRESS_QUERY = `SELECT last_day, DATE_FORMAT(last_claim_date, '%Y-%m-%d') AS lastClaimDate,
  cycles_completed FROM user_daily_login_progress WHERE user_id=?`;

router.get('/status', async (req, res, next) => {
  try {
    const [rows] = await pool.execute(`${PROGRESS_QUERY} LIMIT 1`, [req.user.id]);
    const calendar = await rewardAdmin.configuredLoginCalendar();
    return res.json({ ok: true, ...statusFromProgress(rows[0], dayKey(), calendar) });
  } catch (error) { next(error); }
});

// POST explícito: há no máximo uma recompensa por conta e data (BR).
// A linha de progresso serializa os resgates concorrentes e o registro diário
// tem uma PK adicional (user_id, claim_date). Em falha, tudo é desfeito.
router.post('/claim', async (req, res, next) => {
  let connection;
  try {
    await ensureStoreCatalog();
    await ensureAdminBanlist();
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const userId = req.user.id;
    const [users] = await connection.execute('SELECT id FROM users WHERE id=? FOR UPDATE', [userId]);
    if (!users.length) { await connection.rollback(); return res.status(404).json({ error: 'Conta não encontrada.' }); }
    await connection.execute('INSERT IGNORE INTO user_daily_login_progress (user_id) VALUES (?)', [userId]);
    const [progressRows] = await connection.execute(`${PROGRESS_QUERY} FOR UPDATE`, [userId]);
    const progress = progressRows[0];
    const today = dayKey();
    if (progress?.lastClaimDate === today) {
      await connection.rollback();
      return res.status(409).json({ error: 'Você já resgatou sua recompensa de hoje.', ...statusFromProgress(progress, today, await rewardAdmin.configuredLoginCalendar(connection)) });
    }
    const day = nextRewardDay(progress.last_day);
    const calendar = await rewardAdmin.configuredLoginCalendar(connection);
    const reward = calendar[day - 1];
    let packId = null;
    let packName = null;
    let packCoverImage = null;
    let cardsPerPack = null;
    const cards = [];
    if (reward.packSlug) {
      const [packs] = await connection.execute(`SELECT id, name, cards_per_pack, cover_image_url FROM card_packs
        WHERE slug=? AND is_active=TRUE LIMIT 1`, [reward.packSlug]);
      const pack = packs[0];
      if (!pack) {
        await connection.rollback();
        return res.status(409).json({ error: `O booster do dia ${day} está indisponível no catálogo. A recompensa permanece pendente, sem consumir o dia.` });
      }
      packId = Number(pack.id);
      packName = pack.name;
      packCoverImage = pack.cover_image_url || null;
      const count = Number(pack.cards_per_pack);
      cardsPerPack = count;
      if (!Number.isInteger(count) || count < 1 || count > 50) {
        throw new Error('O pacote diário tem uma quantidade inválida de cartas.');
      }
      const [items] = await connection.execute(`SELECT pc.card_id, pc.rarity, pc.weight, c.name, c.image_url
        FROM card_pack_cards pc JOIN cards c ON c.id=pc.card_id AND c.is_in_game=TRUE
        WHERE pc.pack_id=? AND pc.weight>0 AND ${SALE_ENABLED_LOCKED_SQL} FOR UPDATE`, [packId]);
      const eligibleItems = filterBoosterEligibleCards(items);
      if (!eligibleItems.length) {
        await connection.rollback();
        return res.status(409).json({ error: 'O booster diário não possui cartas habilitadas. Nenhuma recompensa foi consumida.' });
      }
      for (let index = 0; index < count * (reward.packQuantity || 1); index += 1) {
        const card = weightedPick(eligibleItems);
        await connection.execute(`INSERT INTO user_cards (user_id, card_id, rarity, quantity)
          VALUES (?, ?, ?, 1) ON DUPLICATE KEY UPDATE quantity=quantity+1`,
          [userId, card.card_id, card.rarity]);
        cards.push({ id: Number(card.card_id), name: card.name, rarity: card.rarity, imageUrl: card.image_url });
      }
    }
    // Créditos, cosméticos e cartas fixas do dia são entregues nesta mesma transação.
    const randomCardResults = await rewardAdmin.awardRandomRarityCards(connection, userId, reward.randomCards);
    await rewardAdmin.awardResources(connection, userId, reward);
    const completedCycle = day === DAYS_PER_CYCLE ? 1 : 0;
    await connection.execute(`UPDATE user_daily_login_progress SET last_day=?, last_claim_date=?,
      cycles_completed=cycles_completed+?, total_claims=total_claims+1 WHERE user_id=?`,
    [day, today, completedCycle, userId]);
    await connection.execute(`INSERT INTO user_daily_login_claims
      (user_id, claim_date, cycle_day, coins, diamonds, pack_id, card_rewards)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [userId, today, day, reward.coins, reward.diamonds, packId, JSON.stringify(cards.map(card => ({ id: card.id, rarity: card.rarity })))]);
    await connection.execute(`INSERT INTO user_economy_log
      (user_id, action_type, coin_delta, diamond_delta, tournament_chip_delta, pack_id, quantity, details)
      VALUES (?, 'daily_login', ?, ?, ?, ?, ?, ?)`,
    [userId, reward.coins, reward.diamonds, reward.chips || 0, packId, cards.length,
      JSON.stringify({ day, date: today, cycle: Number(progress.cycles_completed || 0) + 1, packSlug: reward.packSlug,
        cards: cards.map(card => ({ id: card.id, rarity: card.rarity })), randomCardResults, directCards: reward.cards, cosmetics: reward.cosmetics, packQuantity: reward.packQuantity })]);
    const [walletRows] = await connection.execute('SELECT coins, diamonds, tournament_chips FROM users WHERE id=?', [userId]);
    await connection.commit();
    // Metadados opcionais para o modal; o resgate já foi confirmado no banco.
    let rewardVisuals=[];
    try { const [presentation]=await addRewardVisuals(connection,[{reward}]);rewardVisuals=presentation.rewardVisuals||[]; }
    catch (_) { /* Metadados de imagem não podem impedir um resgate concluído. */ }
    return res.json({
      ok: true,
      message: `Dia ${day}: recompensa resgatada com sucesso!`,
      claimed: { ...reward, packId, packName: packName || reward.packName, packCoverImage, cards, cardsPerPack, randomCardResults, directCards: reward.cards, rewardVisuals },
      wallet: { coins: Number(walletRows[0].coins), diamonds: Number(walletRows[0].diamonds),
        tournamentChips: Number(walletRows[0].tournament_chips || 0) },
      ...statusFromProgress({ ...progress, last_day: day, lastClaimDate: today,
        cycles_completed: Number(progress.cycles_completed || 0) + completedCycle }, today, calendar)
    });
  } catch (error) {
    if (connection) { try { await connection.rollback(); } catch (_) {} }
    next(error);
  } finally { if (connection) connection.release(); }
});

module.exports = router;
