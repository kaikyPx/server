'use strict';
const MAX_PLAYERS=200;
function connectedUserIds(io){
 const ids=new Set();
 for(const s of io?.sockets?.sockets?.values?.()||[]){
  if(s.connected===false)continue;
  const id=Number(s.data?.userId);
  if(Number.isSafeInteger(id)&&id>0)ids.add(id);
 }
 return [...ids].sort((a,b)=>a-b);
}
function safeAvatar(url){
 return /^\/uploads\/avatars\/[a-f0-9-]+\.(?:png|jpg|jpeg|webp|gif)$/i.test(String(url||''))?url:null;
}
async function listOnlinePlayers(io,db){
 const ids=connectedUserIds(io);
 if(!ids.length)return{total:0,players:[],updatedAt:new Date().toISOString()};
 const limited=ids.slice(0,MAX_PLAYERS);
 const [rows]=await db.execute(`SELECT id,username,avatar_url FROM users WHERE id IN (${limited.map(()=>'?').join(',')})`,limited);
 // A consulta secundária adiciona apenas a identidade pública do clã.
 // Suporta adapters de teste que oferecem somente execute().
 let clans=[];
 if(typeof db.query==='function'){
   [clans]=await db.query(`SELECT cm.user_id,c.name AS clan_name,c.tag AS clan_tag
     FROM clan_members cm JOIN clans c ON c.id=cm.clan_id
     WHERE cm.user_id IN (${limited.map(()=>'?').join(',')})`,limited);
 }
 const clanByUser=new Map(clans.map(row=>[Number(row.user_id),row]));
 const players=rows.map(row=>({id:Number(row.id),username:String(row.username||''),avatarUrl:safeAvatar(row.avatar_url),
   clanName:clanByUser.get(Number(row.id))?.clan_name||null,clanTag:clanByUser.get(Number(row.id))?.clan_tag||null,
   online:true})).sort((a,b)=>a.username.localeCompare(b.username,'pt-BR'));
 return{total:ids.length,players,hasMore:ids.length>MAX_PLAYERS,updatedAt:new Date().toISOString()};
}
module.exports={MAX_PLAYERS,connectedUserIds,safeAvatar,listOnlinePlayers};
