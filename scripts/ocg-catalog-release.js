'use strict';
require('dotenv').config();
const fs=require('node:fs');const path=require('node:path');
const {planRelease,releaseYear}=require('../engine/ocgcore/catalog');
const {reconcileRelease,eligibleIdsHash}=require('../engine/ocgcore/catalog-reconcile');
const {MARKER,withLegends}=require('../engine/ocgcore/legendary-cards');
const {normalizeCard}=require('../src/services/ygoprodeck.service');
const args=process.argv.slice(2);
function arg(k){const i=args.indexOf(k);return i===-1?undefined:args[i+1];}
async function main(){
 const year=releaseYear(arg('--year')??2002);const apply=args.includes('--apply');const file=arg('--from-file');
 const url=new URL('https://db.ygoprodeck.com/api/v7/cardinfo.php');for(const [key,value] of Object.entries({format:'tcg',misc:'yes',startdate:'1990-01-01',enddate:`${year}-12-31`,dateregion:'tcg'}))url.searchParams.set(key,value);
 const payload=file?JSON.parse(fs.readFileSync(file,'utf8')):await (async()=>{const r=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error(`YGOPRODeck HTTP ${r.status}; nenhuma alteração.`);return r.json();})();
 const plan=planRelease(payload.data,year);const ids=new Set(plan.accepted.map(x=>Number(x.card.id)));
 // Do not let a truncated/wrong-format API response disable the existing catalogue.
 if(ids.size<100||![46986414,89631139,55144522].every(id=>ids.has(id)))throw Error('Fonte de datas incompleta: cartas clássicas de controle ausentes. Nenhuma alteração.');
 const resolved=reconcileRelease(plan);for(const {card} of resolved.accepted)ids.add(Number(card.id));
 const report={year,corrected:resolved.corrected,criterion:'primeira data TCG',source:file?'arquivo informado':url.href,accepted:ids.size,excluded:resolved.excluded};
 const reportFile=path.resolve(`ocg-catalog-release-${year}.json`);fs.writeFileSync(reportFile,JSON.stringify(report,null,2)+'\n');
 console.log(`Até ${year}: ${ids.size} cartas elegíveis; ${resolved.excluded.length} exceções. Relatório: ${reportFile}`);
 if(!apply){console.log('Somente auditoria do corte anual (exceções lendárias ativadas no banco são preservadas na aplicação). Para aplicar, acrescente --apply com o servidor parado e após backup.');return;}
 const {pool}=require('../src/config/database');
 try{
  await pool.execute(`CREATE TABLE IF NOT EXISTS ocg_catalog_release (id TINYINT UNSIGNED PRIMARY KEY, max_year SMALLINT UNSIGNED NOT NULL, eligible_count INT UNSIGNED NOT NULL, excluded_count INT UNSIGNED NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP) ENGINE=InnoDB`);
  const cn=await pool.getConnection();
  try{await cn.beginTransaction();
   // Preserve all existing rows and ownership/economy; only eligibility is replaced.
   const [existing]=await cn.execute('SELECT id,name,first_tcg_date,is_in_game FROM cards');
   let finalPlan=reconcileRelease(plan,existing);
   let legendary;try{[[legendary]]=await cn.execute('SELECT int_value FROM game_system_settings WHERE setting_key=?',[MARKER]);}catch(e){if(e.code!=='ER_NO_SUCH_TABLE')throw e;}
   if(Number(legendary?.int_value)===1)finalPlan=withLegends(finalPlan,existing);
   for(const {card} of finalPlan.accepted)ids.add(Number(card.id));
   const expected=arg('--expected-ids-sha');if(expected&&eligibleIdsHash(ids)!==expected)throw Error('IDs elegíveis mudaram desde a auditoria; aplicação bloqueada.');
   const removed=existing.filter(c=>c.is_in_game&&!ids.has(Number(c.id)));
   console.log(`Cartas anteriormente liberadas que ficarão indisponíveis: ${removed.length} (registros/coleções preservados).`);
   fs.writeFileSync(reportFile,JSON.stringify({...report,accepted:ids.size,excluded:finalPlan.excluded,legendaryExceptions:Number(legendary?.int_value)===1,retained:finalPlan.retained,previouslyEnabledExcluded:removed.map(c=>({id:Number(c.id),date:c.first_tcg_date}))},null,2)+'\n');
   const sql=`INSERT INTO cards(id,name,card_type,frame_type,description,atk,def,level_value,race,attribute_value,archetype,first_tcg_date,image_url,source_url,is_in_game) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,TRUE) ON DUPLICATE KEY UPDATE first_tcg_date=VALUES(first_tcg_date),is_in_game=TRUE`;
   for(const {card,date} of finalPlan.accepted.sort((a,b)=>a.card.id-b.card.id)){
    const c=normalizeCard(card);await cn.execute(sql,[c.id,c.name,c.type,c.frameType,c.description,c.atk,c.def,c.level,c.race,c.attribute,c.archetype,date,c.imageLarge||c.imageUrl,c.sourceUrl]);
   }
   // Disable only cards outside the verified ID set, not their records.
   const disable=existing.filter(c=>c.is_in_game&&!ids.has(Number(c.id))).map(c=>Number(c.id));
   for(let i=0;i<disable.length;i+=500){const batch=disable.slice(i,i+500);await cn.execute(`UPDATE cards SET is_in_game=FALSE WHERE id IN (${batch.map(()=>'?').join(',')})`,batch);}
   await cn.execute('INSERT INTO ocg_catalog_release(id,max_year,eligible_count,excluded_count) VALUES (1,?,?,?) ON DUPLICATE KEY UPDATE max_year=VALUES(max_year),eligible_count=VALUES(eligible_count),excluded_count=VALUES(excluded_count)',[year,ids.size,finalPlan.excluded.length]);
   await cn.commit();console.log(`Catálogo liberado até ${year}. Nenhum deck ou inventário foi apagado.`);
  }catch(e){await cn.rollback();throw e;}finally{cn.release();}
 }finally{await pool.end();}
}
main().catch(e=>{console.error('ERRO:',e.message);process.exitCode=1;});
