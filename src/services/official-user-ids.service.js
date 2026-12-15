'use strict';
const {isRarityAdmin}=require('../game/card-rarity-editor');
const KEY='official_user_id_next_v1';
const reservationKey=id=>'official_user_id_reserved_v1_'+id;
const reservationSQL='SELECT int_value AS reserved_id FROM game_system_settings WHERE setting_key=? FOR UPDATE';
const MAX=4294967294; // int_value is INT UNSIGNED; leave room for the next cursor.
const readSQL="SELECT int_value AS next_id FROM game_system_settings WHERE setting_key='official_user_id_next_v1' FOR UPDATE";
const invalid=()=>Object.assign(Error('Sequência oficial de IDs indisponível. Contate a administração.'),{status:503});
async function cursor(cn){
 const [rows]=await cn.execute(readSQL);
 if(!Array.isArray(rows)||rows.length>1)throw invalid();
 if(!rows.length)return null;
 const n=Number(rows[0].next_id);
 if(!Number.isSafeInteger(n)||n<1||n>MAX+1)throw invalid();
 return n;
}
// Must be called inside the SAME transaction as account, rewards, referral and audit.
// Row lock serializes both registration paths; rollback never consumes an ID.
async function insertUser(cn,sql,args,isReserved=isRarityAdmin){
 const next=await cursor(cn);
 if(next===null)return cn.execute(sql,args); // Existing installations keep AUTO_INCREMENT until explicit activation.
 if(!sql.startsWith('INSERT INTO users (username,')||!sql.includes(') VALUES ('))throw invalid();
 let id=next;
 while(id<=MAX){
  if(!isReserved(id)){
   const [occupied]=await cn.execute('SELECT id FROM users WHERE id=? FOR UPDATE',[id]);
   if(!Array.isArray(occupied))throw invalid();
   if(!occupied.length){
    const [reserved]=await cn.execute(reservationSQL,[reservationKey(id)]);
    if(!Array.isArray(reserved)||reserved.length>1||(reserved.length&&Number(reserved[0].reserved_id)!==id))throw invalid();
    if(!reserved.length)break;
   }
  }
  id++;
 }
 if(id>MAX)throw invalid();
 const explicit=sql.replace('INSERT INTO users (','INSERT INTO users (id, ').replace(') VALUES (',') VALUES (?, ');
 const [result,fields]=await cn.execute(explicit,[id,...args]);
 if(result.affectedRows!==1)throw invalid();
 const [updated]=await cn.execute('UPDATE game_system_settings SET int_value=? WHERE setting_key=? AND int_value=?',[id+1,KEY,next]);
 if(updated.affectedRows!==1)throw invalid();
 return [{...result,insertId:id},fields];
}
// Does not reset existing sequences, renumber players or delete anything.
async function initialize(cn,report,apply=false,preserveIds=[]){
 const next=await cursor(cn);
 if(next!==null)return {alreadyEnabled:true,nextId:next};
 const blocked=()=>Error('Ativação bloqueada: finalize o reset, confira pagamentos e autorize explicitamente as contas oficiais existentes. Nenhum ID foi alterado.');
 if(!report||!Array.isArray(report.adminIds)||!report.adminIds.length||!Array.isArray(preserveIds)||preserveIds.length>1||preserveIds.some(id=>!Number.isSafeInteger(id)||id<=1||id>MAX||report.adminIds.includes(id))||report.accountsToDelete!==preserveIds.length||report.active.length||report.blockers.length||report.financeWarnings.length)throw blocked();
 const [users]=await cn.execute('SELECT id FROM users ORDER BY id FOR UPDATE');
 if(!Array.isArray(users))throw blocked();
 const existing=users.map(r=>Number(r.id));
 const expected=[...report.adminIds,...preserveIds].sort((a,b)=>a-b);
 if(existing.length!==expected.length||existing.some((id,i)=>id!==expected[i]))throw blocked();
 if(existing.includes(1))throw Error('Ativação bloqueada: ID 1 já ocupado.');
 // A verified clean reset must also have no old recovery tokens, referrals or user-specific history.
 const expectedEmpty=['user_password_reset_tokens','referral_codes','referral_attributions','referral_rewards','diamond_payment_orders','diamond_payment_checks','diamond_donations','duels','ranked_bot_matches'];
 for(const table of expectedEmpty){const entry=report.details.find(r=>r.table===table);if(!entry||entry.rows!==0)throw Error('Ativação bloqueada: tabela não vazia ou ausente: '+table);}
 if(apply){
  // Reserve every pre-existing identity, even if its account is deleted later.
  for(const id of existing){const [r]=await cn.execute('INSERT INTO game_system_settings (setting_key,int_value) VALUES (?,?)',[reservationKey(id),id]);if(r.affectedRows!==1)throw invalid();}
  const [r]=await cn.execute('INSERT INTO game_system_settings (setting_key,int_value) VALUES (?,1)',[KEY]);if(r.affectedRows!==1)throw invalid();
 }
 return {alreadyEnabled:false,nextId:1,applied:apply,adminIds:report.adminIds,preservedUserIds:preserveIds,reservedIds:existing};
}
module.exports={KEY,MAX,readSQL,reservationKey,reservationSQL,cursor,insertUser,initialize};
