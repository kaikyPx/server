'use strict';
require('dotenv').config();
const {pool}=require('../src/config/database');
const fs=require('node:fs'),path=require('node:path');
(async()=>{
 try{
  // Single idempotent DDL statement; this deliberately does not run any older migration.
  await pool.query(fs.readFileSync(path.join(__dirname,'../database/migrations/081_ranked_bot_matches.sql'),'utf8'));
  await pool.execute('SELECT id,user_id,season_id,status,rating_change,history_id FROM ranked_bot_matches LIMIT 0');
  console.log('Migração 081 aplicada e tabela validada.');
 }catch(e){console.error('Migração 081 falhou:',e.message);process.exitCode=1;}finally{await pool.end();}
})();
