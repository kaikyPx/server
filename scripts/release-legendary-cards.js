'use strict';
const {MARKER,legendaryEntries,assertIdentities}=require('../engine/ocgcore/legendary-cards');
const {normalizeCard}=require('../src/services/ygoprodeck.service');
async function releaseLegends(pool,{apply=false,logger=console}={}){
 const entries=legendaryEntries();const ids=entries.map(x=>x.card.id);
 logger.table(entries.map(({card,date})=>({id:card.id,nome:card.name,data:date,atributo:card.attribute,atk:card.atk,def:card.def})));
 if(!apply){logger.log('Auditoria local: quatro cartas verificadas no OCGCore. Use --apply após backup e com o servidor parado.');return;}
 const cn=await pool.getConnection();
 try{
  await cn.beginTransaction();
  const [[release]]=await cn.execute('SELECT max_year FROM ocg_catalog_release WHERE id=1 FOR UPDATE');
  if(!release)throw Error('Catálogo anual não inicializado. Libere o catálogo clássico primeiro.');
  const [[marker]]=await cn.execute('SELECT int_value FROM game_system_settings WHERE setting_key=? FOR UPDATE',[MARKER]);
  const [existing]=await cn.execute(`SELECT id,name FROM cards WHERE id IN (${ids.map(()=>'?').join(',')}) FOR UPDATE`,ids);
  assertIdentities(existing);
  const sql=`INSERT INTO cards(id,name,card_type,frame_type,description,atk,def,level_value,race,attribute_value,archetype,first_tcg_date,image_url,source_url,is_in_game) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,TRUE) ON DUPLICATE KEY UPDATE name=VALUES(name),card_type=VALUES(card_type),frame_type=VALUES(frame_type),description=VALUES(description),atk=VALUES(atk),def=VALUES(def),level_value=VALUES(level_value),race=VALUES(race),attribute_value=VALUES(attribute_value),archetype=VALUES(archetype),first_tcg_date=VALUES(first_tcg_date),image_url=COALESCE(NULLIF(image_url,''),VALUES(image_url)),source_url=VALUES(source_url),is_in_game=TRUE`;
  for(const {card,date} of entries){
   const c=normalizeCard(card);await cn.execute(sql,[c.id,c.name,c.type,c.frameType,c.description,c.atk,c.def,c.level,c.race,c.attribute,c.archetype,date,c.imageLarge||c.imageUrl,c.sourceUrl]);
   // First activation explicitly opens single-card sales. Later runs respect Pegasus.
   await cn.execute(`INSERT INTO shop_single_card_sale_overrides(card_id,is_enabled) VALUES (?,TRUE) ON DUPLICATE KEY UPDATE is_enabled=${Number(marker?.int_value)===1?'is_enabled':'TRUE'}`,[c.id]);
  }
  await cn.execute('INSERT INTO game_system_settings(setting_key,int_value) VALUES (?,1) ON DUPLICATE KEY UPDATE int_value=1',[MARKER]);
  await cn.execute('UPDATE ocg_catalog_release SET eligible_count=(SELECT COUNT(*) FROM cards WHERE is_in_game=TRUE) WHERE id=1');
  await cn.commit();logger.log('Quatro cartas lendárias liberadas. Catálogo anual, banlist, decks, inventários e preços personalizados preservados.');
 }catch(e){await cn.rollback();throw e;}finally{cn.release();}
}
if(require.main===module){
 const args=process.argv.slice(2);
 if(args.some(x=>x!=='--apply')){console.error('Uso: node scripts/release-legendary-cards.js [--apply]');process.exitCode=1;}
 else if(!args.includes('--apply'))releaseLegends(null).catch(e=>{console.error(e.message);process.exitCode=1;});
 else {require('dotenv').config();const {pool}=require('../src/config/database');releaseLegends(pool,{apply:true}).catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>pool.end());}
}
module.exports={releaseLegends};
