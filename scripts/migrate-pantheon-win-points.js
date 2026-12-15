'use strict';
const fs=require('node:fs'),path=require('node:path');
async function migrate(db){
 await db.query(fs.readFileSync(path.join(__dirname,'../database/migrations/091_pantheon_win_points.sql'),'utf8'));
 const c=await db.getConnection();
 try{
  await c.beginTransaction();
  const [[control]]=await c.execute('SELECT active_season_id FROM competitive_season_control WHERE id=1 FOR UPDATE');
  if(!control)throw Error('Controle de temporada ausente.');
  const [[floor]]=await c.execute('SELECT activated_at FROM competitive_score_floor_control WHERE id=1');
  if(!floor?.activated_at)throw Error('Migração 090 (piso zero) obrigatória.');
  await c.execute('INSERT IGNORE INTO pantheon_score_control(id,activated_at) VALUES(1,UTC_TIMESTAMP())');
  const [[row]]=await c.execute('SELECT activated_at FROM pantheon_score_control WHERE id=1');
  if(!row?.activated_at)throw Error('Marco de pontuação Pantheon ausente.');
  await c.commit();return row.activated_at;
 }catch(e){await c.rollback();throw e;}finally{c.release();}
}
if(require.main===module){require('dotenv').config();const {pool}=require('../src/config/database');migrate(pool).then(at=>console.log('Migração 091: regras de pontuação Pantheon ativadas em',at)).catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>pool.end());}
module.exports={migrate};
