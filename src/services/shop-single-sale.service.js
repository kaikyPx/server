'use strict';

const { pool } = require('../config/database');

// A comercialização é independente de is_in_game. Sem decisão explícita do
// Pegasus, somente cartas lançadas até 2002 são comercializadas. Data ausente
// não libera a carta por acidente. A mesma política vale para todos os packs.
const DEFAULT_SALE_SQL = "COALESCE(c.first_tcg_date < '2003-01-01', FALSE)";
const salePredicate = (lock = false) => `COALESCE((
  SELECT sale.is_enabled FROM shop_single_card_sale_overrides sale
  WHERE sale.card_id=c.id${lock ? ' FOR UPDATE' : ''}
), ${DEFAULT_SALE_SQL})`;
const SALE_ENABLED_SQL = salePredicate();
const SALE_ENABLED_LOCKED_SQL = salePredicate(true);

let schemaReady;
function ensureShopSingleSaleControls() {
  if (!schemaReady) {
    schemaReady = pool.execute(`CREATE TABLE IF NOT EXISTS shop_single_card_sale_overrides (
      card_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
      is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      changed_by BIGINT UNSIGNED NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_shop_single_sale_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
    ) ENGINE=InnoDB`).catch(error => { schemaReady = null; throw error; });
  }
  return schemaReady;
}

async function listAdminSingleCardSales({query='', status='all', year='all', page=1}={}) {
  await ensureShopSingleSaleControls();
  const q=String(query).trim();
  if (q.length>100 || !['all','enabled','disabled'].includes(status) || !['all','2002','2003','other'].includes(year) || !Number.isSafeInteger(page) || page<1 || page>100000)
    throw Object.assign(new Error('Filtro ou página inválidos.'),{status:400});
  const limit=30;
  const parts=['c.is_in_game=TRUE'];
  const params=[];
  if(q){const match=await require('./card-search.service').cardSearchPredicate(q);parts.push(match.sql);params.push(...match.params);}
  if(status==='enabled')parts.push(SALE_ENABLED_SQL);
  if(status==='disabled')parts.push(`NOT (${SALE_ENABLED_SQL})`);
  if(year==='2002'||year==='2003'){parts.push('c.first_tcg_date>=? AND c.first_tcg_date<?');params.push(`${year}-01-01`,`${Number(year)+1}-01-01`);}
  if(year==='other')parts.push("(c.first_tcg_date IS NULL OR c.first_tcg_date<'2002-01-01' OR c.first_tcg_date>='2004-01-01')");
  const from='FROM cards c';
  const where=parts.join(' AND ');
  const [[count]]=await pool.execute(`SELECT COUNT(*) AS total ${from} WHERE ${where}`,params);
  const [rows]=await pool.execute(`SELECT c.id,c.name,c.image_url,c.card_type,
    DATE_FORMAT(c.first_tcg_date, '%Y-%m-%d') AS release_date, (${SALE_ENABLED_SQL}) AS sale_enabled
    ${from} WHERE ${where} ORDER BY c.name,c.id LIMIT ? OFFSET ?`,[...params,limit,(page-1)*limit]);
  return {cards:rows.map(row=>({id:Number(row.id),name:row.name,imageUrl:row.image_url,type:row.card_type,releaseDate:row.release_date||null,saleEnabled:Boolean(Number(row.sale_enabled))})),
    total:Number(count.total||0),page,limit};
}

async function updateSingleCardSale(cardId, enabled, userId) {
  await ensureShopSingleSaleControls();
  if (!Number.isSafeInteger(cardId)||cardId<=0||typeof enabled!=='boolean')
    throw Object.assign(new Error('Informe uma carta e um status válido.'),{status:400});
  let connection;
  try {
    connection=await pool.getConnection();
    await connection.beginTransaction();
    // Use the same card-row lock as /shop/cards/:id/buy so admin changes
    // cannot race a transaction that is about to charge a player.
    const [cards]=await connection.execute('SELECT id FROM cards WHERE id=? AND is_in_game=TRUE FOR UPDATE',[cardId]);
    if(!cards.length)throw Object.assign(new Error('Carta não habilitada no catálogo.'),{status:404});
    await connection.execute(`INSERT INTO shop_single_card_sale_overrides(card_id,is_enabled,changed_by)
      VALUES (?,?,?) ON DUPLICATE KEY UPDATE is_enabled=VALUES(is_enabled),changed_by=VALUES(changed_by)`,[cardId,enabled?1:0,userId]);
    await connection.commit();
    return {id:cardId,saleEnabled:enabled};
  } catch(error){if(connection)try{await connection.rollback();}catch(_e){}throw error;}
  finally{if(connection)connection.release();}
}

async function excludeDisabledSingleSales(cards) {
  if (!cards?.length)return [];
  await ensureShopSingleSaleControls();
  const ids=[...new Set(cards.map(card=>Number(card.id)).filter(Number.isSafeInteger))];
  if(!ids.length)return [];
  const [rows]=await pool.execute(`SELECT c.id AS card_id FROM cards c
    WHERE NOT (${SALE_ENABLED_SQL}) AND c.id IN (${ids.map(()=>'?').join(',')})`,ids);
  const blocked=new Set(rows.map(row=>Number(row.card_id)));
  return cards.filter(card=>!blocked.has(Number(card.id)));
}

module.exports={SALE_ENABLED_SQL,SALE_ENABLED_LOCKED_SQL,ensureShopSingleSaleControls,listAdminSingleCardSales,updateSingleCardSale,excludeDisabledSingleSales};
