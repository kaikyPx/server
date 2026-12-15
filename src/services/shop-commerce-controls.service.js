'use strict';
// MetaDuel 0.16.127: painel comercial. Sem modificar preços de booster ou revenda.
const {pool}=require('../config/database');
const {STORE_RARITY_SQL}=require('../game/card-rarity-editor');
const {getSingleCardPrice,getSingleCardDiamondPrice}=require('../game/shop.rules');
let initialized;
const MAX_GOLD=10000000;
const MAX_DIAMONDS=100000;
async function ensureShopCommerceControls(db=pool){
  const migrate=async()=>{
    await db.execute(`CREATE TABLE IF NOT EXISTS shop_commerce_controls (
      setting_key VARCHAR(64) NOT NULL PRIMARY KEY,
      is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      changed_by BIGINT UNSIGNED NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await db.execute(`CREATE TABLE IF NOT EXISTS shop_single_card_prices (
      card_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
      price_gold INT UNSIGNED NOT NULL,
      price_diamonds INT UNSIGNED NOT NULL,
      changed_by BIGINT UNSIGNED NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_shop_custom_price_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  };
  if(db!==pool)return migrate();
  if(!initialized)initialized=migrate().catch(error=>{initialized=null;throw error;});
  return initialized;
}
async function isDiamondShopEnabled(db=pool){
  await ensureShopCommerceControls(db);
  const [rows]=await db.execute('SELECT is_enabled FROM shop_commerce_controls WHERE setting_key=? LIMIT 1',['diamonds_tab']);
  // Sem configuração explícita, mantém o comportamento da 0.16.126.
  return !rows.length || Number(rows[0].is_enabled)===1;
}
async function setDiamondShopEnabled(enabled,userId,db=pool){
  if(typeof enabled!=='boolean')throw Object.assign(new Error('Informe verdadeiro ou falso para a aba Diamantes.'),{status:400});
  await ensureShopCommerceControls(db);
  await db.execute(`INSERT INTO shop_commerce_controls(setting_key,is_enabled,changed_by) VALUES ('diamonds_tab',?,?)
    ON DUPLICATE KEY UPDATE is_enabled=VALUES(is_enabled),changed_by=VALUES(changed_by)`,[enabled?1:0,userId]);
  return {enabled};
}
function positivePrice(raw,max,kind){
  if(typeof raw!=='number'||!Number.isSafeInteger(raw)||raw<1||raw>max)
    throw Object.assign(new Error(`Preço em ${kind} deve ser inteiro entre 1 e ${max.toLocaleString('pt-BR')}.`),{status:400});
  return raw;
}
function resolveCardPrices(rarity,customGold,customDiamonds){
  const fallbackGold=getSingleCardPrice(rarity||'common');
  const fallbackDiamonds=getSingleCardDiamondPrice(rarity||'common');
  return {priceGold:Number.isSafeInteger(Number(customGold))&&Number(customGold)>0?Number(customGold):fallbackGold,
    priceDiamonds:Number.isSafeInteger(Number(customDiamonds))&&Number(customDiamonds)>0?Number(customDiamonds):fallbackDiamonds,
    customized:customGold!=null&&customDiamonds!=null};
}
async function priceDetailsForAdmin(cards,db=pool){
  if(!cards.length)return cards;
  await ensureShopCommerceControls(db);
  const ids=cards.map(row=>Number(row.id));
  const [rows]=await db.execute(`SELECT c.id, ${STORE_RARITY_SQL} AS rarity,
    prices.price_gold, prices.price_diamonds
    FROM cards c LEFT JOIN shop_single_card_prices prices ON prices.card_id=c.id
    WHERE c.id IN (${ids.map(()=>'?').join(',')})`,ids);
  const details=new Map(rows.map(row=>[Number(row.id),row]));
  return cards.map(card=>{
    const price=details.get(Number(card.id));
    return {...card,...resolveCardPrices(price?.rarity||'common',price?.price_gold,price?.price_diamonds),rarity:price?.rarity||'common'};
  });
}
async function setSingleCardPrices(cardId,priceGold,priceDiamonds,userId,db=pool){
  if(!Number.isSafeInteger(cardId)||cardId<=0)throw Object.assign(new Error('Carta inválida.'),{status:400});
  positivePrice(priceGold,MAX_GOLD,'Ouro');positivePrice(priceDiamonds,MAX_DIAMONDS,'Diamantes');
  await ensureShopCommerceControls(db);
  const cn=await db.getConnection();
  try{
    await cn.beginTransaction();
    // Mesmo lock de /api/shop/cards/:id/buy: preço não muda durante cobrança.
    const [cards]=await cn.execute('SELECT id FROM cards WHERE id=? AND is_in_game=TRUE FOR UPDATE',[cardId]);
    if(!cards.length)throw Object.assign(new Error('Carta não habilitada no catálogo.'),{status:404});
    await cn.execute(`INSERT INTO shop_single_card_prices(card_id,price_gold,price_diamonds,changed_by) VALUES (?,?,?,?)
      ON DUPLICATE KEY UPDATE price_gold=VALUES(price_gold),price_diamonds=VALUES(price_diamonds),changed_by=VALUES(changed_by)`,
      [cardId,priceGold,priceDiamonds,userId]);
    await cn.commit();return {id:cardId,priceGold,priceDiamonds,customized:true};
  }catch(error){try{await cn.rollback();}catch(_e){}throw error;}finally{cn.release();}
}
module.exports={ensureShopCommerceControls,isDiamondShopEnabled,setDiamondShopEnabled,resolveCardPrices,priceDetailsForAdmin,setSingleCardPrices};
