'use strict';

const express = require('express');
const { RANKED_POINT_CHANGES } = require('../game/match-rewards');
const seasons = require('../services/competitive-seasons-016141.service');
const router = express.Router();

// Por padrão, mantém o ranking sazonal usado também pelos destaques da arena.
// O geral é uma consulta explícita de pontos líquidos históricos.
router.get('/', async (req, res, next) => {
  try {
    const requested = req.query.seasonId;
    if (requested != null && requested !== 'general' && !/^[1-9]\d{0,14}$/.test(String(requested))) {
      return res.status(400).json({ error: 'Temporada inválida.' });
    }
    const limit = Math.min(200, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    if (requested === 'general') {
      const rawPlayer = req.query.playerId;
      if (rawPlayer != null && !/^[1-9]\d{0,14}$/.test(String(rawPlayer))) {
        return res.status(400).json({ error: 'Jogador inválido.' });
      }
      const data = await seasons.generalLeaderboard({limit,playerId:rawPlayer == null ? null : Number(rawPlayer)});
      res.setHeader('Cache-Control', 'private, no-store');
      return res.json({ranking:'geral',season:null,players:data.players,standing:data.standing,totalPlayers:data.total,limit,
        pointsPerWin:RANKED_POINT_CHANGES.win,pointsPerLoss:RANKED_POINT_CHANGES.loss,casualAffectsRating:false,updatedAt:new Date().toISOString()});
    }
    const list = await seasons.listSeasons();
    const selected = requested
      ? list.find(item => String(item.id) === String(requested))
      : list.find(item => item.status === 'active') || list[0];
    if (requested && !selected) return res.status(404).json({ error: 'Temporada não encontrada.' });
    res.setHeader('Cache-Control', 'private, no-store');
    if (!selected) return res.json({ ranking: 'temporada', season: null, players: [], totalPlayers: 0,
      limit, pointsPerWin: 30, pointsPerLoss: -20, casualAffectsRating: false });
    const data = await seasons.seasonLeaderboard(selected.id, { limit });
    res.json({ ranking: 'temporada', season: data.season, players: data.players,
      totalPlayers: data.total, limit, pointsPerWin: RANKED_POINT_CHANGES.win,
      pointsPerLoss: RANKED_POINT_CHANGES.loss, casualAffectsRating: false,
      updatedAt: new Date().toISOString() });
  } catch (error) { next(error); }
});

module.exports = router;
