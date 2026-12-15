'use strict';
require('dotenv').config();
const {pool}=require('../src/config/database');const fs=require('node:fs'),path=require('node:path');
(async()=>{try{for(const sql of fs.readFileSync(path.join(__dirname,'../database/migrations/083_battle_pass.sql'),'utf8').split(';').map(s=>s.trim()).filter(Boolean))await pool.query(sql);for(const table of ['battle_pass_control','battle_passes','battle_pass_players','battle_pass_mission_claims','battle_pass_reward_claims'])await pool.query(`SELECT * FROM ${table} LIMIT 0`);console.log('Migração 083 aplicada e tabelas validadas.');}catch(e){console.error('Migração 083 falhou:',e.message);process.exitCode=1;}finally{await pool.end();}})();
