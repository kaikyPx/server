'use strict';
// Mantém apenas métricas agregadas: nenhum IP, token, corpo, query string ou stack.
const startedAt = new Date().toISOString();
const rows = new Map();
let lastErrorAt = null;
function record(status, req) {
  const code=Number(status);
  if (!Number.isInteger(code) || code<400) return;
  const group=code>=500?'5xx':code===429?'429':'4xx';
  // req.route.path é um padrão Express, sem ID da URL real ou query string.
  const route=typeof req?.route?.path === 'string' && req.route.path.length<=100 ? req.route.path : 'não identificada';
  const key=`${group}:${route}`;
  if (!rows.has(key) && rows.size>=60) { const other=`${group}:outras`; rows.set(other,(rows.get(other)||0)+1); }
  else rows.set(key,(rows.get(key)||0)+1);
  if (code>=500)lastErrorAt=new Date().toISOString();
}
function snapshot() {
  const items=Array.from(rows,([key,count])=>({category:key.split(':')[0],route:key.substring(key.indexOf(':')+1),count}));
  return {startedAt,lastErrorAt,total5xx:items.filter(x=>x.category==='5xx').reduce((a,x)=>a+x.count,0),
    total4xx:items.filter(x=>x.category!=='5xx').reduce((a,x)=>a+x.count,0),
    groups:items.sort((a,b)=>b.count-a.count).slice(0,20)};
}
module.exports={record,snapshot};
