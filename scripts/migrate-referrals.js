'use strict';
require('dotenv').config();
const {pool}=require('../src/config/database');
const fs=require('node:fs'),path=require('node:path');
(async()=>{try{
 const sql=fs.readFileSync(path.join(__dirname,'../database/migrations/082_referral_rewards.sql'),'utf8');
 for(const statement of sql.split(';').map(s=>s.trim()).filter(Boolean))await pool.query(statement);
 await pool.execute('SELECT user_id,code FROM referral_codes LIMIT 0');
 await pool.execute('SELECT referred_id,referrer_id FROM referral_attributions LIMIT 0');
 await pool.execute('SELECT source_type,source_id,review_required,reward_amount FROM referral_rewards LIMIT 0');
 console.log('Migração 082 aplicada e tabelas validadas.');
}catch(e){console.error('Migração 082 falhou:',e.message);process.exitCode=1;}finally{await pool.end();}})();
