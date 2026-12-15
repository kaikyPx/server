'use strict';
require('dotenv').config();
const {pool}=require('../src/config/database');
const fs=require('node:fs'),path=require('node:path');
(async()=>{try{
 const ddl=fs.readFileSync(path.join(__dirname,'../database/migrations/088_tournament_entry_fee.sql'),'utf8').split(';').map(s=>s.trim()).filter(Boolean);
 for(const sql of ddl){
  const m=/^ALTER TABLE (tournaments|tournament_participants) ADD COLUMN ([a-z_]+) (VARCHAR\(16\)|INT UNSIGNED|DATETIME) (NULL|NOT NULL) DEFAULT (NULL|0)$/.exec(sql);
  if(!m)throw Error('DDL inesperado.');
  const [,table,column,type,nullable,defaultValue]=m;
  let [[row]]=await pool.query(`SHOW COLUMNS FROM ${table} LIKE ?`,[column]);
  if(!row){await pool.query(sql);[[row]]=await pool.query(`SHOW COLUMNS FROM ${table} LIKE ?`,[column]);}
  if(!row||row.Type.toLowerCase()!==type.toLowerCase()||row.Null!==(nullable==='NULL'?'YES':'NO')||(defaultValue==='NULL'?row.Default!==null:String(row.Default)!=='0'))throw Error(`Coluna incompatível: ${table}.${column}`);
 }
 await pool.execute('SELECT entry_fee_currency,entry_fee_amount FROM tournaments LIMIT 0');
 await pool.execute('SELECT paid_fee_currency,paid_fee_amount,fee_refunded_at FROM tournament_participants LIMIT 0');
 await require('../src/services/economy-security-016132.service').ensureEconomySecurity();
 console.log('Migração 088: taxas e reembolsos validados.');
}catch(e){console.error(e.message);process.exitCode=1;}finally{await pool.end();}})();
