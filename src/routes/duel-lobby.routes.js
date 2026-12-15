'use strict';

const express = require('express');
const { pool } = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const { serializeRecentDuel } = require('../game/duel-lobby-summary');

// ID namespace reserved for virtual matches; no link to a fake user.
async function botHistory(userId,limit){
 const [rows]=await pool.execute(`SELECT (1000000000000+history_id) AS id,user_id AS player1Id,
 IF(won,user_id,0) AS winnerId,1 AS ranked,1 AS resultApplied,rating_change AS ratingChangeP1,
 finished_at AS finishedAt,bot_name AS opponentName,1 AS isBot FROM ranked_bot_matches
 WHERE user_id=? AND status='finished' AND won IN (0,1) ORDER BY finished_at DESC,history_id DESC LIMIT ?`,[userId,limit]);
 return rows;
}
function combine(a,b,limit){return [...a,...b].sort((x,y)=>new Date(y.finishedAt)-new Date(x.finishedAt)||Number(y.id)-Number(x.id)).slice(0,limit);}
const router = express.Router();
router.use(requireAuth);

// Histórico do próprio jogador. Mantém o resumo da arena (LIMIT 6) separado
// da busca detalhada de confrontos no Perfil, sem expor partidas alheias.
router.get('/history', async (req, res, next) => {
  try {
    const userId = Number(req.user.id);
    const [duels] = await pool.execute(`
      SELECT d.id, d.player1_id AS player1Id, d.winner_id AS winnerId,
        d.ranked, d.result_applied AS resultApplied,
        d.rating_change_p1 AS ratingChangeP1, d.rating_change_p2 AS ratingChangeP2,
        d.finished_at AS finishedAt,
        rival.id AS opponentId, rival.username AS opponentName, rival.avatar_url AS opponentAvatarUrl
      FROM duels d
      JOIN users rival ON rival.id = CASE WHEN d.player1_id=? THEN d.player2_id ELSE d.player1_id END
      WHERE (d.player1_id=? OR d.player2_id=?) AND d.status='finished'
      ORDER BY d.finished_at DESC, d.id DESC LIMIT 100`,
    [userId, userId, userId]);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({ history: combine(duels,await botHistory(userId,100),100).map(row => serializeRecentDuel(row, userId)), limit: 100 });
  } catch (error) { next(error); }
});

router.get('/overview', async (req, res, next) => {
  try {
    const userId = Number(req.user.id);
    const [duels] = await pool.execute(`
      SELECT d.id, d.player1_id AS player1Id, d.winner_id AS winnerId,
        d.ranked, d.result_applied AS resultApplied,
        d.rating_change_p1 AS ratingChangeP1, d.rating_change_p2 AS ratingChangeP2,
        d.finished_at AS finishedAt, rival.username AS opponentName
      FROM duels d
      JOIN users rival ON rival.id = CASE WHEN d.player1_id=? THEN d.player2_id ELSE d.player1_id END
      WHERE (d.player1_id=? OR d.player2_id=?) AND d.status='finished'
      ORDER BY d.finished_at DESC, d.id DESC LIMIT 6`, [userId, userId, userId]);
    const [stats] = await pool.execute(`
      SELECT COUNT(*) AS games,
        COALESCE(SUM(CASE WHEN winner_id=? THEN 1 ELSE 0 END),0) AS wins,
        COALESCE(SUM(CASE WHEN winner_id<>? THEN 1 ELSE 0 END),0) AS losses
      FROM duels WHERE ranked=TRUE AND status='finished' AND result_applied=TRUE
        AND winner_id IS NOT NULL AND (player1_id=? OR player2_id=?)`,
    [userId, userId, userId, userId]);
    // Contador geral para a Área do Duelista: ranqueadas + casuais terminadas.
    // Não contabiliza partidas abertas, empates ou resultados sem vencedor válido.
    const [overallRows] = await pool.execute(`
      SELECT COUNT(*) AS games,
        COALESCE(SUM(CASE WHEN winner_id=? THEN 1 ELSE 0 END),0) AS wins,
        COALESCE(SUM(CASE WHEN winner_id<>? THEN 1 ELSE 0 END),0) AS losses
      FROM duels WHERE status='finished' AND winner_id IS NOT NULL
        AND winner_id IN (player1_id, player2_id)
        AND (player1_id=? OR player2_id=?)`, [userId, userId, userId, userId]);
    const [[botStats]]=await pool.execute("SELECT COUNT(*) AS games,COALESCE(SUM(won),0) AS wins,COALESCE(SUM(NOT won),0) AS losses FROM ranked_bot_matches WHERE user_id=? AND status='finished'",[userId]);
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({
      history: combine(duels,await botHistory(userId,6),6).map(row => serializeRecentDuel(row, userId)),
      rankedStats: {
        games: Number(stats[0]?.games || 0)+Number(botStats.games||0),
        wins: Number(stats[0]?.wins || 0)+Number(botStats.wins||0),
        losses: Number(stats[0]?.losses || 0)+Number(botStats.losses||0)
      },
      overallStats: {
        games: Number(overallRows[0]?.games || 0)+Number(botStats.games||0),
        wins: Number(overallRows[0]?.wins || 0)+Number(botStats.wins||0),
        losses: Number(overallRows[0]?.losses || 0)+Number(botStats.losses||0)
      }
    });
  } catch (error) { next(error); }
});

module.exports = router;
