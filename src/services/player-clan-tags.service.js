'use strict';
// Somente identidade pública e associação ATUAL. Nunca muda username nem retorna dados privados.
const MAX_KEYS=60;
function normalizeKeys(raw){
 if(!Array.isArray(raw)||raw.length>MAX_KEYS) throw Object.assign(new Error('Lista de jogadores inválida.'),{status:400});
 return [...new Set(raw.map(key=>{
  if(typeof key!=='string'||!( /^i:[1-9]\d{0,12}$/.test(key) || /^n:(?=[a-z0-9_ ]{2,32}$)[a-z0-9_]+(?: [a-z0-9_]+)*(?![\s\S])/.test(key))) throw Object.assign(new Error('Identificador inválido.'),{status:400});
  return key;
 }))];
}
async function getClanTags(db,raw){
 const keys=normalizeKeys(raw), result=Object.fromEntries(keys.map(k=>[k,null]));
 const ids=keys.filter(k=>k.startsWith('i:')).map(k=>Number(k.slice(2)));
 const names=keys.filter(k=>k.startsWith('n:')).map(k=>k.slice(2));
 const clauses=[],params=[];
 if(ids.length){clauses.push(`u.id IN (${ids.map(()=>'?').join(',')})`);params.push(...ids);}
 if(names.length){clauses.push(`u.username IN (${names.map(()=>'?').join(',')})`);params.push(...names);}
 if(!clauses.length)return result;
 const [rows]=await db.execute(`SELECT u.id,u.username,c.tag FROM users u JOIN clan_members cm ON cm.user_id=u.id JOIN clans c ON c.id=cm.clan_id WHERE (${clauses.join(' OR ')})`,params);
 for(const row of rows){
  const tag=String(row.tag||'');if(!/^[A-Za-z0-9]{1,6}$/.test(tag))continue;
  for(const k of [`i:${row.id}`,`n:${String(row.username).toLowerCase()}`])if(Object.hasOwn(result,k))result[k]=tag;
 }
 return result;
}
module.exports={normalizeKeys,getClanTags};
