'use strict';
require('dotenv').config();
const {pool}=require('../src/config/database');
const fs=require('node:fs'), path=require('node:path');
(async()=>{
 try {
  const [columns]=await pool.query("SHOW COLUMNS FROM tournaments LIKE 'required_patent'");
  if (!columns.length) await pool.query(fs.readFileSync(path.join(__dirname,'../database/migrations/087_tournament_required_patent.sql'),'utf8'));
  const [[column]]=await pool.query("SHOW COLUMNS FROM tournaments LIKE 'required_patent'");
  if (!column || column.Type.toLowerCase() !== 'varchar(24)' || column.Null !== 'YES') throw Error('Coluna required_patent incompatível.');
  await pool.execute('SELECT required_patent FROM tournaments LIMIT 1');
  console.log('Migração 087: patente exigida validada.');
 } catch(error) { console.error(error.message); process.exitCode=1; }
 finally { await pool.end(); }
})();
