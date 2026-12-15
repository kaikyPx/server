'use strict';
// Reset the commercial overrides once, at the administrator's explicit request.
// The annual duel catalogue and all owned data remain untouched.
require('dotenv').config();
const {SALE_ENABLED_SQL}=require('../src/services/shop-single-sale.service');
const MARKER='card_sales_2002_initial_reset_v1';
async function initializeShopRelease(pool, {expected,apply=false,logger=console}={}){
 const cn=await pool.getConnection();
 try{
  const [[db]]=await cn.query('SELECT DATABASE() AS name');
  if(!expected||db.name!==expected)throw Error('Informe --database com o nome exato do banco conectado.');
  const [[catalog]]=await cn.execute('SELECT max_year FROM ocg_catalog_release WHERE id=1');
  if(!catalog||Number(catalog.max_year)<2003)throw Error('Catálogo anual até 2003 não encontrado.');
  const [[unknown]]=await cn.execute('SELECT COUNT(*) AS total FROM cards WHERE is_in_game=TRUE AND first_tcg_date IS NULL');
  if(Number(unknown.total)>0)throw Error('Existem cartas jogáveis sem data TCG; revise o catálogo antes de aplicar.');
  await cn.beginTransaction();
  const [[marker]]=await cn.execute('SELECT is_enabled FROM shop_commerce_controls WHERE setting_key=? FOR UPDATE',[MARKER]);
  if(apply&&!marker){
   await cn.execute('INSERT INTO shop_commerce_controls(setting_key,is_enabled) VALUES (?,TRUE)',[MARKER]);
   const [removed]=await cn.execute(`DELETE sale FROM shop_single_card_sale_overrides sale JOIN cards c ON c.id=sale.card_id
     WHERE c.is_in_game=TRUE AND c.first_tcg_date<'2004-01-01'`);
   logger.log(`Preferências comerciais anteriores de 2002/2003 reinicializadas: ${removed.affectedRows}.`);
  }
  const [years]=await cn.execute(`SELECT YEAR(c.first_tcg_date) AS ano,COUNT(*) AS jogaveis,
    SUM(CASE WHEN ${SALE_ENABLED_SQL} THEN 1 ELSE 0 END) AS venda_liberada
    FROM cards c WHERE c.is_in_game=TRUE GROUP BY YEAR(c.first_tcg_date) ORDER BY ano`);
  logger.table(years);
  if(apply&&!marker && years.some(row=>(Number(row.ano)<=2002&&Number(row.venda_liberada)!==Number(row.jogaveis))||(Number(row.ano)===2003&&Number(row.venda_liberada)!==0)))throw Error('Verificação do corte comercial falhou.');
  const [coverage]=await cn.execute(`SELECT COUNT(*) AS liberadas_sem_pack_ativo FROM cards c WHERE c.is_in_game=TRUE AND ${SALE_ENABLED_SQL}
    AND NOT EXISTS(SELECT 1 FROM card_pack_cards pc JOIN card_packs p ON p.id=pc.pack_id WHERE pc.card_id=c.id AND pc.weight>0 AND p.is_active=TRUE)`);
  logger.table(coverage);
  if(apply){await cn.commit();logger.log(marker?'Configuração inicial já aplicada; ajustes do Pegasus preservados.':'Corte comercial aplicado. Nenhuma carta ou coleção excluída.');}
  else{await cn.rollback();logger.log('Somente leitura. Use --apply após backup e com o servidor parado.');}
 }catch(e){await cn.rollback();throw e;}finally{cn.release();}
}
if(require.main===module){
 const {pool}=require('../src/config/database');
 const args=process.argv.slice(2);const i=args.indexOf('--database');
 initializeShopRelease(pool,{expected:i<0?null:args[i+1],apply:args.includes('--apply')})
   .catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>pool.end());
}
module.exports={initializeShopRelease,MARKER};
