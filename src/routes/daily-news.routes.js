'use strict';
// Mounted only AFTER the existing authentication and Pegasus ACL middleware.
const express = require('express');
const { pool } = require('../config/database');
const news = require('../services/daily-news.service');
const { isAllowedAdminWriteOrigin } = require('../middleware/admin-origin');
function handler(fn) {
  return async (req,res,next) => {
    res.set('Cache-Control','private, no-store');
    try { await news.ensureDailyNews(); await fn(req,res); } catch (e) { next(e); }
  };
}
const player = express.Router();
player.get('/', handler(async (req,res) => res.json(await news.offer(pool,req.user.id))));
player.post('/dismiss', (req,res,next) => isAllowedAdminWriteOrigin(req) ? next() : res.status(403).json({error:'Origem não autorizada.'}),
  handler(async (req,res) => res.json({ dismissed: await news.dismiss(pool,req.user.id,req.body) })));
const admin = express.Router();
admin.get('/', handler(async (req,res) => {
  const today = news.dayKey(), day = req.query.day === undefined ? today : news.validateDay(req.query.day);
  res.json({ today, maxNews: news.MAX_NEWS, items: await news.adminGet(pool,day) });
}));
admin.put('/', handler(async (req,res) => res.json({ item: await news.adminSave(pool,req.body) })));
admin.post('/disable', handler(async (req,res) => { await news.adminDisable(pool,req.body?.day,req.body?.slot); res.json({ok:true}); }));
module.exports = { player, admin };
