'use strict';
const {cardSearchPredicate}=require('./card-search.service');
const crypto=require('node:crypto');
const {pool}=require('../config/database');
const {BOOSTER_COVER_ART,getBoosterCover}=require('../game/booster-cover-art');
const {normalizeBoosterDraft,slugifyBooster}=require('../game/booster-pack-editor');
const {filterBoosterEligibleCards,isBoosterEligibleCard}=require('../game/booster-banlist-policy');
const {calculateRarityOdds}=require('../game/store-product-preview');
const {ensureRarityOverrides}=require('./card-rarity-admin.service');
const {resolvePackItem}=require('../game/card-rarity-editor');
const ORIGINAL_SLUGS=new Set(Object.keys(BOOSTER_COVER_ART));
let schemaPromise;
function fail(message,status=400){const error=new Error(message);error.status=status;throw error;}
async function ensurePackEditorSchema(){
  if (!schemaPromise) schemaPromise=pool.execute(`CREATE TABLE IF NOT EXISTS shop_pack_editor_state (
    pack_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    changed_by BIGINT UNSIGNED NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_shop_pack_editor_pack FOREIGN KEY (pack_id) REFERENCES card_packs(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`).catch(error=>{schemaPromise=null;throw error;});
  await schemaPromise;
}
async function listManagedPackSlugs(){
  await ensurePackEditorSchema();
  const [rows]=await pool.execute('SELECT p.slug FROM card_packs p JOIN shop_pack_editor_state s ON s.pack_id=p.id');
  return new Set(rows.map(row=>row.slug));
}
async function listAdminPacks(){
  await require('./shop.service').ensureStoreCatalog();
  await ensurePackEditorSchema();
  await ensureRarityOverrides();
  const [rows]=await pool.execute(`SELECT p.id,p.slug,p.name,p.description,p.price_coins,p.price_currency,
    p.price_tournament_chips,p.cards_per_pack,p.cover_image_url,p.is_active,p.sort_order,
    (s.pack_id IS NOT NULL) AS is_managed
    FROM card_packs p LEFT JOIN shop_pack_editor_state s ON s.pack_id=p.id
    ORDER BY p.sort_order,p.id`);
  const [cards]=await pool.execute(`SELECT pc.pack_id,pc.card_id AS id,pc.rarity,pc.weight,
    c.name,c.image_url,c.card_type,c.is_in_game,o.rarity AS global_rarity
    FROM card_pack_cards pc JOIN cards c ON c.id=pc.card_id
    LEFT JOIN card_rarity_overrides o ON o.card_id=pc.card_id
    ORDER BY pc.pack_id,c.name,c.id`);
  const byPack=new Map();
  for (const row of cards){
    const id=Number(row.pack_id);
    if (!byPack.has(id))byPack.set(id,[]);
    byPack.get(id).push({id:Number(row.id),name:row.name,imageUrl:row.image_url||'',
      type:row.card_type,approved:Boolean(row.is_in_game),eligible:isBoosterEligibleCard({id:Number(row.id),name:row.name}),rarity:row.rarity,weight:Number(row.weight),globalRarity:row.global_rarity||null});
  }
  return rows.map(row=>{
    const id=Number(row.id),selected=byPack.get(id)||[],managed=Boolean(row.is_managed);
    const effective=filterBoosterEligibleCards(selected.filter(card=>card.approved)).map(card=>
      resolvePackItem({...card,override_rarity:card.globalRarity},row.price_currency, {preserveWeight:managed}));
    return {id,slug:row.slug,name:row.name,description:row.description||'',
      priceCurrency:row.price_currency||'coins',priceCoins:Number(row.price_coins)||0,
      priceTournamentChips:Number(row.price_tournament_chips)||0,
      cardsPerPack:Number(row.cards_per_pack),sortOrder:Number(row.sort_order),
      coverImage:managed?(row.cover_image_url||getBoosterCover(row.slug)):getBoosterCover(row.slug,row.cover_image_url),
      coverImageUrl:row.cover_image_url||'',isActive:Boolean(row.is_active),isManaged:managed,
      isOriginal:ORIGINAL_SLUGS.has(row.slug),cards:selected,
      eligibleCount:effective.length,odds:calculateRarityOdds(effective)};
  });
}
async function searchPackCards(query){
  await require('./shop.service').ensureStoreCatalog();
  const q=String(query||'').trim();
  if(!q || q.length>100)fail('Digite um nome ou ID de carta (até 100 caracteres).');
  const match=await cardSearchPredicate(q);
  const [rows]=await pool.execute(`SELECT c.id,c.name,c.image_url,c.card_type
    FROM cards c WHERE c.is_in_game=TRUE AND ${match.sql}
    ORDER BY CASE WHEN CAST(c.id AS CHAR)=? THEN 0 ELSE 1 END,c.name,c.id LIMIT 40`,[...match.params,q]);
  return rows.map(row=>({id:Number(row.id),name:row.name,imageUrl:row.image_url||'',type:row.card_type,eligible:isBoosterEligibleCard({id:Number(row.id),name:row.name})}));
}
async function writePack(payload,editorId,packId=null){
  const draft=normalizeBoosterDraft(payload);
  await require('./shop.service').ensureStoreCatalog();
  await ensurePackEditorSchema();
  if (packId!==null && (!Number.isSafeInteger(packId)||packId<=0)) fail('ID de booster inválido.');
  let connection;
  try {
    connection=await pool.getConnection();
    await connection.beginTransaction();
    let id=packId;
    if (id!==null){
      const [current]=await connection.execute('SELECT id,slug FROM card_packs WHERE id=? FOR UPDATE',[id]);
      if(!current.length)fail('Booster não encontrado.',404);
    }
    if(draft.cards.length){
      const ids=draft.cards.map(item=>item.id);
      const [approved]=await connection.execute(`SELECT id,name,is_in_game FROM cards WHERE id IN (${ids.map(()=>'?').join(',')}) FOR UPDATE`,ids);
      if(approved.length!==ids.length||approved.some(row=>!row.is_in_game))
        fail('Uma ou mais cartas não estão aprovadas no catálogo. Remova as cartas indisponíveis.');
      if(draft.isActive && !filterBoosterEligibleCards(approved).length)
        fail('Este booster não possui cartas elegíveis pela banlist; mantenha como rascunho ou escolha cartas permitidas.');
    }
    if (id===null){
      const slug=`custom-${slugifyBooster(draft.name)}-${crypto.randomBytes(4).toString('hex')}`;
      const [result]=await connection.execute(`INSERT INTO card_packs
        (slug,name,description,price_coins,price_currency,price_tournament_chips,cards_per_pack,cover_image_url,is_active,sort_order)
        VALUES (?,?,?,?,?,?,?,?,?,?)`,[slug,draft.name,draft.description,draft.priceCoins,draft.priceCurrency,
        draft.priceTournamentChips,draft.cardsPerPack,draft.coverImageUrl,draft.isActive,draft.sortOrder]);
      id=Number(result.insertId);
    } else {
      await connection.execute(`UPDATE card_packs SET name=?,description=?,price_coins=?,price_currency=?,
        price_tournament_chips=?,cards_per_pack=?,cover_image_url=?,is_active=?,sort_order=? WHERE id=?`,
      [draft.name,draft.description,draft.priceCoins,draft.priceCurrency,draft.priceTournamentChips,
        draft.cardsPerPack,draft.coverImageUrl,draft.isActive,draft.sortOrder,id]);
      await connection.execute('DELETE FROM card_pack_cards WHERE pack_id=?',[id]);
    }
    for(const card of draft.cards)
      await connection.execute('INSERT INTO card_pack_cards (pack_id,card_id,rarity,weight) VALUES (?,?,?,?)',
        [id,card.id,card.rarity,card.weight]);
    await connection.execute(`INSERT INTO shop_pack_editor_state(pack_id,changed_by) VALUES (?,?)
      ON DUPLICATE KEY UPDATE changed_by=VALUES(changed_by),updated_at=CURRENT_TIMESTAMP`,[id,editorId]);
    await connection.commit();
    return id;
  }catch(error){if(connection)try{await connection.rollback();}catch(_e){}throw error;}
  finally{if(connection)connection.release();}
}
async function deletePack(packId){
  if (!Number.isSafeInteger(packId)||packId<=0)fail('Booster inválido.');
  await require('./shop.service').ensureStoreCatalog();
  let connection;
  try {
    connection=await pool.getConnection();await connection.beginTransaction();
    const [pack]=await connection.execute('SELECT id,slug FROM card_packs WHERE id=? FOR UPDATE',[packId]);
    if(!pack.length)fail('Booster não encontrado.',404);
    if(ORIGINAL_SLUGS.has(pack[0].slug))fail('Boosters oficiais não podem ser excluídos. Despublique-os no editor.',409);
    const [[usage]]=await connection.execute(`SELECT COUNT(*) AS total FROM user_economy_log WHERE pack_id=?`,[packId]);
    if(Number(usage.total)>0)fail('Este booster já foi comprado. Despublique-o para preservar o histórico.',409);
    await connection.execute('DELETE FROM card_packs WHERE id=?',[packId]);
    await connection.commit();
    return {id:packId};
  }catch(error){if(connection)try{await connection.rollback();}catch(_e){}throw error;}
  finally{if(connection)connection.release();}
}
module.exports={ensurePackEditorSchema,listManagedPackSlugs,listAdminPacks,searchPackCards,writePack,deletePack};
