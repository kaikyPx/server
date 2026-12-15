'use strict';
require('dotenv').config();
const {pool}=require('../src/config/database');
const fs=require('node:fs'),path=require('node:path');
(async()=>{try{
 for(const sql of fs.readFileSync(path.join(__dirname,'../database/migrations/084_reward_mail.sql'),'utf8').split(';').map(s=>s.trim()).filter(Boolean))await pool.query(sql);
 for(const table of ['reward_mail','reward_mail_recipients'])await pool.query(`SELECT * FROM ${table} LIMIT 0`);
 console.log('Migração 084 aplicada e tabelas validadas.');
}catch(e){console.error('Migração 084 falhou:',e.message);process.exitCode=1;}finally{await pool.end();}})();
