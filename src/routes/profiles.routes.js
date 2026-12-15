'use strict';

const express = require('express');
const { pool } = require('../config/database');
const { serializeRecentDuel } = require('../game/duel-lobby-summary');

const router = express.Router();

const PLACEMENTS = Object.freeze({
  champion: { placement: 1, label: 'Campeão', trophy: 'gold' },
  runner_up: { placement: 2, label: 'Vice-campeão', trophy: 'silver' },
  third_place: { placement: 3, label: '3º lugar', trophy: 'bronze' }
});

router.get('/:id', async (req, res, next) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Identificador de jogador inválido.' });
    }

    const [users] = await pool.execute(
      'SELECT id, username, avatar_url, rating, created_at FROM users WHERE id=? LIMIT 1',
      [userId]
    );
    if (!users.length) return res.status(404).json({ error: 'Perfil não encontrado.' });
    const user = users[0];

    const [statsRows] = await pool.execute(`
      SELECT COUNT(*) AS games, COALESCE(SUM(won),0) AS wins, COALESCE(SUM(1-won),0) AS losses
      FROM (
        SELECT player1_id AS player_id, CASE WHEN winner_id=player1_id THEN 1 ELSE 0 END AS won
        FROM duels WHERE ranked=TRUE AND status='finished' AND result_applied=TRUE AND winner_id IS NOT NULL
        UNION ALL
        SELECT player2_id AS player_id, CASE WHEN winner_id=player2_id THEN 1 ELSE 0 END AS won
        FROM duels WHERE ranked=TRUE AND status='finished' AND result_applied=TRUE AND winner_id IS NOT NULL
      ) AS ranked_results WHERE player_id=?`,
      [userId]
    );

    const [trophyCountRows] = await pool.execute(`
      SELECT COUNT(*) AS total_trophies,
        COALESCE(SUM(tp.status='champion'),0) AS gold_count,
        COALESCE(SUM(tp.status='runner_up'),0) AS silver_count,
        COALESCE(SUM(tp.status='third_place'),0) AS bronze_count
      FROM tournament_participants tp JOIN tournaments t ON t.id=tp.tournament_id
      WHERE tp.user_id=? AND t.status='completed' AND tp.status IN ('champion','runner_up','third_place')`,
      [userId]
    );

    const [trophyRows] = await pool.execute(`
      SELECT t.id AS tournament_id, t.title AS tournament_title, t.finished_at,
        tp.status AS placement_status, pr.placement, pr.coins, pr.chips, pr.trophy_image_url AS trophy_image_url,
        c.name AS prize_card_name
      FROM tournament_participants tp
      JOIN tournaments t ON t.id=tp.tournament_id AND t.status='completed'
      JOIN tournament_prizes pr ON pr.tournament_id=tp.tournament_id AND (
        (tp.status='champion' AND pr.placement=1) OR
        (tp.status='runner_up' AND pr.placement=2) OR
        (tp.status='third_place' AND pr.placement=3)
      )
      JOIN cards c ON c.id=pr.card_id
      WHERE tp.user_id=?
      ORDER BY t.finished_at DESC, pr.placement ASC, t.id DESC
      LIMIT 100`,
      [userId]
    );

    // Exposição controlada: apenas cartas possuídas, respeitando a vitrine escolhida, até oito cartas
    // para a vitrine. Não expõe raridades por cópia, decks individuais nem saldo.
    const [[collectionTotals], [featuredRows], [deckCountRows], [catalogRows], [duelRows], [botRows]] = await Promise.all([
      pool.execute(`SELECT COUNT(DISTINCT uc.card_id) AS unique_cards,
          COALESCE(SUM(uc.quantity), 0) AS total_copies
        FROM user_cards uc JOIN cards c ON c.id=uc.card_id AND c.is_in_game=TRUE
        WHERE uc.user_id=? AND uc.quantity>0`, [userId]),
      pool.execute(`SELECT c.id, c.name, c.image_url AS imageUrl,
          SUM(uc.quantity) AS quantity
        FROM user_cards uc JOIN cards c ON c.id=uc.card_id AND c.is_in_game=TRUE
        LEFT JOIN profile_featured_cards pfc ON pfc.user_id=uc.user_id AND pfc.card_id=uc.card_id
        WHERE uc.user_id=? AND uc.quantity>0
        GROUP BY c.id, c.name, c.image_url
        ORDER BY CASE WHEN MAX(pfc.slot) IS NULL THEN 1 ELSE 0 END ASC,
          MAX(pfc.slot) ASC, quantity DESC, c.name ASC, c.id ASC LIMIT 8`, [userId]),
      pool.execute('SELECT COUNT(*) AS amount FROM decks WHERE user_id=?', [userId]),
      pool.execute('SELECT COUNT(*) AS amount FROM cards WHERE is_in_game=TRUE'),
      pool.execute(`SELECT d.id, d.player1_id AS player1Id, d.winner_id AS winnerId,
          d.ranked, d.result_applied AS resultApplied,
          d.rating_change_p1 AS ratingChangeP1, d.rating_change_p2 AS ratingChangeP2,
          d.finished_at AS finishedAt,
          rival.id AS opponentId, rival.username AS opponentName, rival.avatar_url AS opponentAvatarUrl
        FROM duels d
        JOIN users rival ON rival.id=CASE WHEN d.player1_id=? THEN d.player2_id ELSE d.player1_id END
        WHERE (d.player1_id=? OR d.player2_id=?) AND d.status='finished'
        ORDER BY d.finished_at DESC, d.id DESC LIMIT 100`, [userId, userId, userId]),
      pool.execute(`SELECT (1000000000000+history_id) AS id,user_id AS player1Id,
        CASE WHEN won=1 THEN user_id ELSE 0 END AS winnerId,1 AS ranked,1 AS resultApplied,
        rating_change AS ratingChangeP1,finished_at AS finishedAt,bot_name AS opponentName,1 AS isBot
        FROM ranked_bot_matches WHERE user_id=? AND status='finished' AND won IN (0,1)
        ORDER BY finished_at DESC,history_id DESC LIMIT 100`, [userId])
    ]);
    const duelHistory = [...duelRows, ...botRows]
      .sort((a,b) => (new Date(b.finishedAt) - new Date(a.finishedAt)) || Number(b.id)-Number(a.id))
      .slice(0,100).map(row => serializeRecentDuel(row, userId));
    const collection = {
      uniqueCards: Number(collectionTotals[0]?.unique_cards || 0),
      totalCopies: Number(collectionTotals[0]?.total_copies || 0),
      catalogTotal: Number(catalogRows[0]?.amount || 0),
      decksCount: Number(deckCountRows[0]?.amount || 0),
      featuredCards: featuredRows.map(row => ({
        id: Number(row.id), name: row.name, imageUrl: row.imageUrl || null,
        quantity: Number(row.quantity || 0)
      }))
    };

    const trophies = trophyRows.map(row => {
      const placement = Number(row.placement);
      const key = placement === 1 ? 'champion' : placement === 2 ? 'runner_up' : 'third_place';
      const metadata = PLACEMENTS[key];
      return {
        id: `${Number(row.tournament_id)}-${placement}`,
        tournamentId: Number(row.tournament_id),
        tournamentTitle: row.tournament_title,
        finishedAt: row.finished_at,
        placement,
        placementLabel: metadata.label,
        trophy: metadata.trophy,
        trophyImage: require('../services/tournament-trophy-url-016155').displayedTrophy(placement,row.trophy_image_url),
        coins: Number(row.coins || 0),
        chips: Number(row.chips || 0),
        prizeCardName: row.prize_card_name
      };
    });
    const trophyCounts = trophyCountRows[0] || {};
    const counts = { gold: Number(trophyCounts.gold_count || 0), silver: Number(trophyCounts.silver_count || 0), bronze: Number(trophyCounts.bronze_count || 0) };
    const stats = statsRows[0] || { games: 0, wins: 0, losses: 0 };

    // A API pública entrega somente vitrine resumida, resultados finalizados e troféus;
    // nunca inclui e-mail, saldos, conteúdo de decks, inventário integral ou tokens.
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    return res.json({ profile: {
      id: Number(user.id), username: user.username, avatarUrl: user.avatar_url || null,
      rating: Number(user.rating ?? 0), createdAt: user.created_at || null,
      rankedStats: { games: Number(stats.games || 0), wins: Number(stats.wins || 0), losses: Number(stats.losses || 0),
        winRate: Number(stats.games) ? Math.round((Number(stats.wins) / Number(stats.games)) * 1000) / 10 : 0 },
      trophyCounts: counts,
      totalTrophies: Number(trophyCounts.total_trophies || 0),
      trophies, collection, recentDuels: duelHistory.slice(0, 4), duelHistory
    } });
  } catch (error) { next(error); }
});

module.exports = router;
