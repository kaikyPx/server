'use strict';
const fs=require('node:fs');const path=require('node:path');
async function migrate(db){
 await db.query(fs.readFileSync(path.join(__dirname,'../database/migrations/090_competitive_score_floor.sql'),'utf8'));
 const c=await db.getConnection();
 try{
  await c.beginTransaction();
  const [[control]]=await c.execute('SELECT active_season_id FROM competitive_season_control WHERE id=1 FOR UPDATE');
  if(!control)throw Error('Controle de temporada ausente.');
  await c.execute('INSERT IGNORE INTO competitive_score_floor_control(id,activated_at) VALUES(1,UTC_TIMESTAMP())');
  const [result]=await c.execute('UPDATE users SET rating=0 WHERE rating<0');
  const [[row]]=await c.execute('SELECT activated_at FROM competitive_score_floor_control WHERE id=1');
  if(!row?.activated_at)throw Error('Marco do piso zero ausente.');
  await c.commit();return {corrected:result.affectedRows,activatedAt:row.activated_at};
 }catch(e){await c.rollback();throw e;}finally{c.release();}
}
if(require.main===module){require('dotenv').config();const {pool}=require('../src/config/database');migrate(pool).then(r=>console.log('Migração 090: piso zero ativado; contas corrigidas:',r.corrected)).catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>pool.end());}
module.exports={migrate};
