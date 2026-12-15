'use strict';
const express = require('express');
const { pool } = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const seasonal = require('../services/competitive-seasons-016141.service');
const { rankedWinStreak, summaryFromRows, detailedMatch, roundPercent } = require('../game/competitive-statistics');
const router = express.Router();
router.use(requireAuth);
const positiveId = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
const pageSize = (value, max = 50) => Math.min(max, Math.max(1, Number.parseInt(value, 10) || 20));
const noStore = res => res.setHeader('Cache-Control','private, no-store');

router.get('/seasons', async (req,res,next) => {
  try {
    const list=await seasonal.listSeasons();const current=list.find(s=>s.status==='active')||null;
    noStore(res);res.json({current,seasons:list,globalRatingResets:true,
      policy:'Temporadas temáticas de 30 dias. Premiação e reinício em zero no encerramento.'});
  } catch(error){next(error);}
});
router.get('/seasons/:id/ranking', async(req,res,next)=>{
  try {const id=positiveId(req.params.id);if(!id)return res.status(400).json({error:'Temporada inválida.'});
    const data=await seasonal.seasonLeaderboard(id,{limit:pageSize(req.query.limit,200)});
    noStore(res);res.json(data);
  }catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
router.get('/seasons/:id/prizes',async(req,res,next)=>{
 try {const id=positiveId(req.params.id);if(!id)return res.status(400).json({error:'Temporada inválida.'});
  const [prizes]=await Promise.all([seasonal.getPrizes(pool,id)]);noStore(res);res.json({prizes});
 }catch(error){next(error);}
});
router.get('/players/:id/seasons/:seasonId',async(req,res,next)=>{
 try {
  const userId=positiveId(req.params.id),seasonId=positiveId(req.params.seasonId);
  if(!userId||!seasonId)return res.status(400).json({error:'Jogador ou temporada inválida.'});
  const data=await seasonal.playerSeasonStanding(userId,seasonId);noStore(res);res.json(data);
 }catch(error){if(error.status)return res.status(error.status).json({error:error.message});next(error);}
});
router.get('/players/:id/season-awards',async(req,res,next)=>{
 try {const id=positiveId(req.params.id);if(!id)return res.status(400).json({error:'Jogador inválido.'});
  const awards=await seasonal.playerAwards(id);noStore(res);res.json({awards});
 }catch(error){next(error);}
});

router.get('/players/:id/stats', async(req,res,next) => {
  try {
    const userId=positiveId(req.params.id);
    if (!userId) return res.status(400).json({error:'Jogador inválido.'});
    const [users]=await pool.execute('SELECT id,username,rating FROM users WHERE id=? LIMIT 1',[userId]);
    if (!users.length) return res.status(404).json({error:'Jogador não encontrado.'});
    const [rows]=await pool.execute(`SELECT ranked,COUNT(*) AS games,
      SUM(IF(winner_id=?,1,0)) AS wins,SUM(IF(winner_id IS NOT NULL AND winner_id<>?,1,0)) AS losses,
      SUM(IF(winner_id IS NULL,1,0)) AS draws,
      AVG(CASE WHEN started_at IS NOT NULL AND finished_at>=started_at
        THEN TIMESTAMPDIFF(SECOND,started_at,finished_at)/60 ELSE NULL END) AS avg_minutes
      FROM duels WHERE status='finished' AND (winner_id IS NULL OR winner_id IN (player1_id,player2_id))
        AND (player1_id=? OR player2_id=?) GROUP BY ranked`,[userId,userId,userId,userId]);
    const [recent]=await pool.execute(`SELECT ranked,winner_id FROM duels
      WHERE status='finished' AND ranked=TRUE
        AND (winner_id IS NULL OR winner_id IN (player1_id,player2_id)) AND (player1_id=? OR player2_id=?)
      ORDER BY finished_at DESC,id DESC LIMIT 100`,[userId,userId]);
    const stats=summaryFromRows(rows,rankedWinStreak(recent,userId));
    noStore(res);res.json({userId,username:users[0].username,rating:Number(users[0].rating||0),stats});
  } catch(error) {next(error);}
});

router.get('/me/matches', async(req,res,next) => {
  try {
    const userId=Number(req.user.id), limit=pageSize(req.query.limit,50), before= req.query.before == null ? null : positiveId(req.query.before);
    if (req.query.before != null && !before) return res.status(400).json({error:'Cursor inválido.'});
    const mode=String(req.query.mode||'all'), result=String(req.query.result||'all');
    if (!['all','ranked','casual','bot'].includes(mode)||!['all','win','loss','draw'].includes(result)) return res.status(400).json({error:'Filtro inválido.'});
    // Both sources use the same numeric ID namespace as the recent history.
    // A cursor refers only to a match owned by this user; order by completion,
    // not by the virtual ID (which would put all bots before every PvP duel).
    const filters=[], params=[userId,userId,userId,userId];
    if(mode==='ranked') filters.push('m.ranked=1');
    if(mode==='casual') filters.push('m.ranked=0');
    if(mode==='bot') filters.push('m.isBot=1');
    if(result==='win'){filters.push('m.winnerId=?');params.push(userId);}
    if(result==='loss'){filters.push('m.winnerId IS NOT NULL AND m.winnerId<>?');params.push(userId);}
    if(result==='draw') filters.push('m.winnerId IS NULL');
    if(before){filters.push(`EXISTS (SELECT 1 FROM ordered c WHERE c.id=? AND
      (m.sortAt<c.sortAt OR (m.sortAt=c.sortAt AND m.id<c.id)))`);params.push(before);}
    params.push(limit+1);
    const [rows]=await pool.execute(`WITH matches AS (
      SELECT d.id,d.player1_id AS player1Id,d.winner_id AS winnerId,
      d.ranked,d.result_applied AS resultApplied,d.rating_before_p1 AS ratingBeforeP1,
      d.rating_before_p2 AS ratingBeforeP2,d.rating_change_p1 AS ratingChangeP1,
      d.rating_change_p2 AS ratingChangeP2,d.started_at AS startedAt,d.finished_at AS finishedAt,
      CASE WHEN d.started_at IS NOT NULL AND d.finished_at>=d.started_at
        THEN TIMESTAMPDIFF(SECOND,d.started_at,d.finished_at)/60 ELSE NULL END AS durationMinutes,
      rival.id AS opponentId,rival.username COLLATE utf8mb4_unicode_ci AS opponentName,0 AS isBot
      FROM duels d JOIN users rival ON rival.id=CASE WHEN d.player1_id=? THEN d.player2_id ELSE d.player1_id END
      WHERE d.status='finished' AND (d.player1_id=? OR d.player2_id=?)
        AND (d.winner_id IS NULL OR d.winner_id IN (d.player1_id,d.player2_id))
      UNION ALL
      SELECT (1000000000000+b.history_id),b.user_id,CASE WHEN b.won=1 THEN b.user_id ELSE 0 END,
      1,1,b.rating_before,NULL,b.rating_change,NULL,b.started_at,b.finished_at,
      CASE WHEN b.started_at IS NOT NULL AND b.finished_at>=b.started_at
        THEN TIMESTAMPDIFF(SECOND,b.started_at,b.finished_at)/60 ELSE NULL END,
      NULL,b.bot_name COLLATE utf8mb4_unicode_ci,1
      FROM ranked_bot_matches b WHERE b.user_id=? AND b.status='finished' AND b.won IN (0,1)
    ), ordered AS (
      SELECT matches.*, COALESCE(finishedAt,startedAt,'1000-01-01 00:00:00') AS sortAt FROM matches
    ) SELECT m.* FROM ordered m ${filters.length?'WHERE '+filters.join(' AND '):''}
      ORDER BY m.sortAt DESC,m.id DESC LIMIT ?`,params);
    const more=rows.length>limit, selected=rows.slice(0,limit);
    noStore(res);res.json({matches:selected.map(row=>detailedMatch(row,userId)),nextCursor:more?Number(selected.at(-1).id):null, limit});
  } catch(error){next(error);}
});
module.exports=router;
