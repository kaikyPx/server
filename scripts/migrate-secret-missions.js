'use strict';
require('dotenv').config();
const {pool}=require('../src/config/database');
const fs=require('node:fs'),path=require('node:path');
(async()=>{try{
 for(const sql of fs.readFileSync(path.join(__dirname,'../database/migrations/085_secret_missions.sql'),'utf8').split(';').map(s=>s.trim()).filter(Boolean))await pool.query(sql);
 await pool.query('SELECT * FROM secret_missions LIMIT 0');
 const [indexes]=await pool.query("SHOW INDEX FROM user_economy_log WHERE Key_name='idx_economy_action_id'");
 if(!indexes.length)await pool.query('ALTER TABLE user_economy_log ADD INDEX idx_economy_action_id (action_type,id)');
 const {candidateQuery}=require('../src/services/secret-missions.service');
 for(const metric of require('../src/game/mission-rules').METRICS)await pool.execute(candidateQuery(metric),['18446744073709551615',1]);
 console.log('Migração 085 aplicada e índice de missões validado.');
}catch(e){console.error('Migração 085 falhou:',e.message);process.exitCode=1;}finally{await pool.end();}})();
