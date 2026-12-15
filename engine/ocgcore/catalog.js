'use strict';
const fs=require('node:fs');const path=require('node:path');const {DatabaseSync}=require('node:sqlite');
const base=path.join(__dirname,'card-data');
let index;
function readIndex(){
 if(index)return index;
 const db=new DatabaseSync(path.join(base,'cards.cdb'),{readOnly:true});
 try{index=new Map(db.prepare('SELECT d.id,d.alias,d.type,d.atk,d.def,d.level,CAST(d.race AS TEXT) AS race,CAST(d.setcode AS TEXT) AS setcode,d.attribute,t.name,t.desc AS description, t.str1,t.str2,t.str3,t.str4,t.str5,t.str6,t.str7,t.str8,t.str9,t.str10,t.str11,t.str12,t.str13,t.str14,t.str15,t.str16 FROM datas d JOIN texts t ON t.id=d.id').all().map(c=>[Number(c.id),c]));return index;}finally{db.close();}
}
function scriptCode(c){return c.alias&&Math.abs(c.alias-c.id)<10?c.alias:c.id;}
function playable(c){
 if(!c||![1,2,4].includes(c.type&7)||(c.type&0x4000))return false;
 if((c.type&0x10)&&!(c.type&0x1000000))return true;
 const name=`c${scriptCode(c)}.lua`;return ['', 'official'].some(dir=>fs.existsSync(path.join(base,'CardScripts',dir,name)));
}
function validDate(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;const d=new Date(value+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===value?value:null;}
function releaseYear(value){const n=Number(value);if(!Number.isInteger(n)||n<2002||n>2099)throw Error('Ano deve ser inteiro entre 2002 e 2099.');return n;}
function planRelease(data,year,lookup=code=>readIndex().get(code),allowed=playable){
 year=releaseYear(year);if(!Array.isArray(data)||!data.length)throw Error('Catálogo de datas vazio ou inválido.');
 const accepted=[],excluded=[],seen=new Set();
 for(const card of data){const id=Number(card.id),date=validDate(card.misc_info?.[0]?.tcg_date);if(!Number.isSafeInteger(id)||id<=0||seen.has(id))throw Error('ID inválido ou duplicado na fonte de datas.');seen.add(id);
  if(!date){excluded.push({id,name:card.name,reason:'sem data TCG verificável'});continue;}if(date>`${year}-12-31`)continue;
  if(/token|skill card|rush duel|maximum monster/i.test(card.type||'')){excluded.push({id,name:card.name,date,reason:'não é carta jogável TCG'});continue;}
  const raw=lookup(id);if(!raw||!allowed(raw)){excluded.push({id,name:card.name,date,reason:raw?'tipo/script oficial indisponível':'ID ausente na BabelCDB'});continue;}
  if(!card.name||!card.type)throw Error(`Metadados incompletos para ${id}`);accepted.push({card,raw,date});
 }
 if(!accepted.length)throw Error('Nenhuma carta elegível; nada será alterado.');
 return {year,accepted,excluded};
}
module.exports={readIndex,playable,scriptCode,validDate,releaseYear,planRelease};
