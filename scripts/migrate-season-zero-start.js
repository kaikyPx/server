'use strict';
require('dotenv').config();
const {pool}=require('../src/config/database');
(async()=>{try{
 let [[row]]=await pool.query("SHOW COLUMNS FROM competitive_seasons LIKE 'initial_points'");
 if(!row){await pool.query('ALTER TABLE competitive_seasons ADD COLUMN initial_points INT NOT NULL DEFAULT 1000');[[row]]=await pool.query("SHOW COLUMNS FROM competitive_seasons LIKE 'initial_points'");}
 if(!row||!/^int(?:\(11\))?$/i.test(row.Type)||row.Null!=='NO'||String(row.Default)!=='1000')throw Error('Coluna initial_points incompatível.');
 await pool.query('ALTER TABLE users ALTER COLUMN rating SET DEFAULT 0');
 const [[rating]]=await pool.query("SHOW COLUMNS FROM users LIKE 'rating'");
 if(!rating||String(rating.Default)!=='0')throw Error('Default rating não confirmado.');
 console.log('Migração 089 validada: temporadas existentes preservadas, novas iniciam em zero.');
}catch(e){console.error(e.message);process.exitCode=1;}finally{await pool.end();}})();
