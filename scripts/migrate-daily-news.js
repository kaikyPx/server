'use strict';
require('dotenv').config();
const { pool } = require('../src/config/database');
const { ensureDailyNews } = require('../src/services/daily-news.service');
(async () => { try { await ensureDailyNews(); console.log('Tabelas de notícias diárias verificadas.'); } catch (error) { console.error(error.message); process.exitCode=1; } finally { await pool.end(); } })();
