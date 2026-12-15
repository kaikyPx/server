'use strict';
require('dotenv').config();
const {pool}=require('../src/config/database');
const fs=require('node:fs'),path=require('node:path');
(async()=>{try{
 const [[row]]=await pool.query('SELECT DATABASE() AS db');
 console.log('Migração de identidade no banco:',row.db);
 await pool.query(fs.readFileSync(path.join(__dirname,'../database/migrations/092_profile_identity.sql'),'utf8'));
 await pool.query('SELECT user_id,title_key,featured_keys FROM profile_identity LIMIT 0');
 console.log('Migração 092 aplicada.');
}catch(e){console.error('Migração 092 falhou:',e.message);process.exitCode=1;}finally{await pool.end();}})();
