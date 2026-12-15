'use strict';
const crypto = require('crypto');
const {pool} = require('../config/database');
const {YUGI_DECK_CARD_NAMES,YUGI_CARD_RARITIES,normalizeYugiCardName} = require('../game/starter-deck-yugi');
const {KAIBA_DECK_CARD_NAMES,KAIBA_CARD_RARITIES} = require('../game/starter-deck-kaiba');
const {JOEY_DECK_CARD_NAMES,JOEY_CARD_RARITIES,JOEY_FUSION_NAMES} = require('../game/starter-deck-joey');
const {PEGASUS_DECK_CARD_NAMES,PEGASUS_RARITIES} = require('../game/starter-deck-pegasus');
const {normalizeStructureForm,validateStructureCardTypes} = require('../game/structure-deck-editor');
const {structureRewards} = require('../game/structure-deck-media');
const {mapPreviewCard,aggregateStructureCards} = require('../game/store-product-preview');
const {STORE_RARITY_SQL} = require('../game/card-rarity-editor');
const {SALE_ENABLED_SQL,SALE_ENABLED_LOCKED_SQL,ensureShopSingleSaleControls}=require('./shop-single-sale.service');
const {ensureRarityOverrides} = require('./card-rarity-admin.service');
let tablesPromise;
const BASE_DECKS = [
 {slug:'starter-deck-yugi',name:'Deck Inicial de Yugi',subtitle:'O primeiro deck do Rei dos Jogos',description:'Lista histórica original do Starter Deck: Yugi (SDY), com 50 cartas clássicas. Inclui cartas proibidas no formato oficial atual; indicado para duelos casuais.',priceCoins:750,accent:'gold',coverName:'Dark Magician',names:YUGI_DECK_CARD_NAMES,rarities:YUGI_CARD_RARITIES,sortOrder:0},
 {slug:'starter-deck-kaiba',name:'Deck Inicial de Kaiba',subtitle:'O poder do Dragão Branco de Olhos Azuis',description:'Lista histórica original do Starter Deck: Kaiba (SDK), com 50 cartas clássicas. Inclui cartas proibidas no formato oficial atual; indicado para duelos casuais.',priceCoins:750,accent:'blue',coverName:'Blue-Eyes White Dragon',names:KAIBA_DECK_CARD_NAMES,rarities:KAIBA_CARD_RARITIES,sortOrder:1}
];
function errorStatus(message, status=400) {const error=new Error(message); error.status=status; throw error;}
async function ensureStructureTables() {
 await ensureRarityOverrides();
 if (!tablesPromise) tablesPromise = (async()=>{
   await pool.execute(`CREATE TABLE IF NOT EXISTS shop_structure_decks (
     id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
     slug VARCHAR(100) NOT NULL UNIQUE, name VARCHAR(80) NOT NULL,
     subtitle VARCHAR(130) NOT NULL DEFAULT '', description VARCHAR(800) NOT NULL DEFAULT '',
     price_coins INT UNSIGNED NOT NULL DEFAULT 750,
     cover_card_id BIGINT UNSIGNED NULL, accent VARCHAR(20) NOT NULL DEFAULT 'gold',
     sort_order INT NOT NULL DEFAULT 0, is_active BOOLEAN NOT NULL DEFAULT FALSE,
     created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
     updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
     INDEX idx_shop_structure_order (is_active, sort_order, id),
     CONSTRAINT fk_shop_structure_cover FOREIGN KEY (cover_card_id) REFERENCES cards(id) ON DELETE SET NULL
   ) ENGINE=InnoDB`);
   await pool.execute(`CREATE TABLE IF NOT EXISTS shop_structure_deck_cards (
     structure_id BIGINT UNSIGNED NOT NULL, card_id BIGINT UNSIGNED NOT NULL,
     quantity TINYINT UNSIGNED NOT NULL DEFAULT 1,
     deck_section ENUM('main','extra') NOT NULL DEFAULT 'main',
     rarity VARCHAR(24) NOT NULL DEFAULT 'common',
     PRIMARY KEY (structure_id, card_id),
     CONSTRAINT fk_shop_structure_cards_structure FOREIGN KEY (structure_id) REFERENCES shop_structure_decks(id) ON DELETE CASCADE,
     CONSTRAINT fk_shop_structure_cards_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE RESTRICT
   ) ENGINE=InnoDB`);
   await pool.execute(`CREATE TABLE IF NOT EXISTS shop_structure_bootstrap (
     id TINYINT UNSIGNED NOT NULL PRIMARY KEY, seeded BOOLEAN NOT NULL DEFAULT FALSE
   ) ENGINE=InnoDB`);
   // Migração incremental: nenhum dado antigo é apagado.
   const [existing]=await pool.execute(`SELECT column_name AS md_column FROM information_schema.columns
     WHERE table_schema=DATABASE() AND table_name='shop_structure_decks'
       AND column_name IN ('cover_image_url','deckbox_image_url','sleeve_image_url')`);
   const names=new Set(existing.map(row=>row.md_column));
   for(const name of ['cover_image_url','deckbox_image_url','sleeve_image_url']){
     if(!names.has(name)) {try{await pool.execute(`ALTER TABLE shop_structure_decks ADD COLUMN ${name} VARCHAR(250) NULL DEFAULT NULL`);}catch(error){if(error.code!=='ER_DUP_FIELDNAME')throw error;}}
   }
 })().catch(error=>{tablesPromise=null;throw error;});
 await tablesPromise;
}
async function seedOriginalStructuresIfNeeded() {
 await ensureStructureTables();
 const connection=await pool.getConnection();
 try {
   await connection.beginTransaction();
   await connection.execute('INSERT IGNORE INTO shop_structure_bootstrap (id,seeded) VALUES (1,FALSE)');
   const [flags]=await connection.execute('SELECT seeded FROM shop_structure_bootstrap WHERE id=1 FOR UPDATE');
   if (Number(flags[0]?.seeded)) {await connection.commit();return;}
   const allNames = [...new Set(BASE_DECKS.flatMap(deck=>deck.names.map(normalizeYugiCardName)))];
   const [rows]=await connection.execute('SELECT id,name,is_in_game FROM cards WHERE is_in_game=TRUE');
   const valid = new Map(rows.filter(row=>allNames.includes(normalizeYugiCardName(row.name))).map(row=>[normalizeYugiCardName(row.name),row]));
   for (const base of BASE_DECKS) {
     const coverId=valid.get(normalizeYugiCardName(base.coverName))?.id||null;
     const [insert]=await connection.execute(`INSERT INTO shop_structure_decks
       (slug,name,subtitle,description,price_coins,cover_card_id,accent,sort_order,is_active)
       VALUES (?,?,?,?,?,?,?,?,TRUE)`,[base.slug,base.name,base.subtitle,base.description,base.priceCoins,coverId,base.accent,base.sortOrder]);
     const quantities=new Map();
     for (const name of base.names) {const row=valid.get(normalizeYugiCardName(name));if (!row) continue;
       const prior=quantities.get(Number(row.id))||{id:Number(row.id),name:row.name,quantity:0};prior.quantity++;quantities.set(prior.id,prior);}
     for (const item of quantities.values()) await connection.execute(`INSERT INTO shop_structure_deck_cards
       (structure_id,card_id,quantity,deck_section,rarity) VALUES (?,?,?,'main',?)`,
       [insert.insertId,item.id,item.quantity,base.rarities[normalizeYugiCardName(item.name)]||'common']);
   }
   await connection.execute('UPDATE shop_structure_bootstrap SET seeded=TRUE WHERE id=1');
   await connection.commit();
 } catch(error) {await connection.rollback();throw error;} finally {connection.release();}
}
// Marco separado: aplica Joey mesmo aos servidores cujo bootstrap SDY/SDK já foi executado.
// Se o administrador excluir Joey depois, o flag permanece e o deck não reaparece.
async function seedJoeyStructureIfNeeded() {
 await ensureStructureTables();
 const connection=await pool.getConnection();
 try {
   await connection.beginTransaction();
   await connection.execute('INSERT IGNORE INTO shop_structure_bootstrap (id,seeded) VALUES (2,FALSE)');
   const [flags]=await connection.execute('SELECT seeded FROM shop_structure_bootstrap WHERE id=2 FOR UPDATE');
   if (Number(flags[0]?.seeded)) { await connection.commit(); return; }
   const names=new Set(JOEY_DECK_CARD_NAMES.map(normalizeYugiCardName));
   const [rows]=await connection.execute('SELECT id,name,card_type,frame_type,is_in_game FROM cards WHERE is_in_game=TRUE');
   const valid=new Map(rows.filter(row=>names.has(normalizeYugiCardName(row.name)))
     .map(row=>[normalizeYugiCardName(row.name),row]));
   // Falha fechada: enquanto houver carta faltante, nenhuma oferta incompleta aparece.
   if (valid.size !== names.size) { await connection.rollback(); return; }
   const cover=valid.get('red eyes black dragon');
   const [result]=await connection.execute(`INSERT INTO shop_structure_decks
     (slug,name,subtitle,description,price_coins,cover_card_id,accent,sort_order,is_active)
     VALUES (?,?,?,?,?,?,?,?,TRUE)`, [
     'starter-deck-joey','Deck Inicial de Joey','O poder do Dragão Negro de Olhos Vermelhos',
     'Starter Deck: Joey (SDJ) original, 50 cartas, incluindo 2 Fusões no Extra Deck. Contém cartas proibidas na banlist atual; recomendado para duelos casuais.',
     750,Number(cover.id),'red',2]);
   const fusionNames=new Set(JOEY_FUSION_NAMES.map(normalizeYugiCardName));
   for (const name of JOEY_DECK_CARD_NAMES) {
     const card=valid.get(normalizeYugiCardName(name));
     const extra=fusionNames.has(normalizeYugiCardName(name));
     await connection.execute(`INSERT INTO shop_structure_deck_cards
       (structure_id,card_id,quantity,deck_section,rarity) VALUES (?,?,1,?,?)`,
       [Number(result.insertId),Number(card.id),extra?'extra':'main',JOEY_CARD_RARITIES[normalizeYugiCardName(name)]||'common']);
   }
   await connection.execute('UPDATE shop_structure_bootstrap SET seeded=TRUE WHERE id=2');
   await connection.commit();
 } catch(error) { await connection.rollback(); throw error; }
 finally { connection.release(); }
}
// Flag independente para servidores já inicializados: não recria produtos excluídos.
async function seedPegasusStructureIfNeeded() {
 await ensureStructureTables();
 const connection=await pool.getConnection();
 try {
   await connection.beginTransaction();
   await connection.execute('INSERT IGNORE INTO shop_structure_bootstrap (id,seeded) VALUES (3,FALSE)');
   const [flags]=await connection.execute('SELECT seeded FROM shop_structure_bootstrap WHERE id=3 FOR UPDATE');
   if (Number(flags[0]?.seeded)) {await connection.commit();return;}
   const names=new Set(PEGASUS_DECK_CARD_NAMES.map(normalizeYugiCardName));
   const [rows]=await connection.execute('SELECT id,name,card_type,is_in_game FROM cards WHERE is_in_game=TRUE');
   const valid=new Map(rows.filter(row=>names.has(normalizeYugiCardName(row.name)))
     .map(row=>[normalizeYugiCardName(row.name),row]));
   // Não vende lista parcial, ou cartas com efeitos ainda bloqueados pelo catálogo.
   if (valid.size!==names.size) {await connection.rollback();return;}
   const [existing]=await connection.execute('SELECT id FROM shop_structure_decks WHERE slug=? LIMIT 1',['starter-deck-pegasus']);
   if (existing.length) {
     await connection.execute('UPDATE shop_structure_bootstrap SET seeded=TRUE WHERE id=3');
     await connection.commit();
     return;
   }
   const cover=valid.get('relinquished');
   const [result]=await connection.execute(`INSERT INTO shop_structure_decks
     (slug,name,subtitle,description,price_coins,cover_card_id,accent,sort_order,is_active)
     VALUES (?,?,?,?,?,?,?,?,TRUE)`,[
     'starter-deck-pegasus','Deck Inicial de Pegasus','O senhor das cartas Toon e dos Rituais',
     'Starter Deck: Pegasus (SDP) original com 50 cartas e Relinquished. Inclui cartas restritas ou proibidas na banlist atual; indicado para partidas casuais.',
     750,Number(cover.id),'violet',3]);
   for (const name of PEGASUS_DECK_CARD_NAMES) {
     const card=valid.get(normalizeYugiCardName(name));
     await connection.execute(`INSERT INTO shop_structure_deck_cards
       (structure_id,card_id,quantity,deck_section,rarity) VALUES (?,?,1,'main',?)`,
       [Number(result.insertId),Number(card.id),PEGASUS_RARITIES[normalizeYugiCardName(name)]||'common']);
   }
   await connection.execute('UPDATE shop_structure_bootstrap SET seeded=TRUE WHERE id=3');
   await connection.commit();
 } catch(error) {await connection.rollback();throw error;}
 finally {connection.release();}
}
async function seedStructuresIfNeeded() {
 await seedOriginalStructuresIfNeeded();
 await seedJoeyStructureIfNeeded();
 await seedPegasusStructureIfNeeded();
}
async function listStructureDecks(includeInactive=false, executor=pool) {
 await seedStructuresIfNeeded();
 await ensureShopSingleSaleControls();
 const [decks]=await executor.execute(`SELECT d.*, cover.image_url AS cover_image
   FROM shop_structure_decks d LEFT JOIN cards cover ON cover.id=d.cover_card_id
   ${includeInactive?'':'WHERE d.is_active=TRUE'} ORDER BY d.sort_order,d.id`);
 const result=[];
 for (const deck of decks) {
   const [rows]=await executor.execute(`SELECT sc.card_id,sc.quantity,sc.deck_section,sc.rarity AS stored_rarity,
     c.id,c.name,c.card_type,c.frame_type,c.description,c.image_url,c.atk,c.def,c.level_value,c.race,c.attribute_value,c.is_in_game,
     (${SALE_ENABLED_SQL}) AS sale_enabled, ${STORE_RARITY_SQL} AS store_rarity
     FROM shop_structure_deck_cards sc JOIN cards c ON c.id=sc.card_id WHERE sc.structure_id=?
     ORDER BY sc.deck_section,c.name,c.id`,[deck.id]);
   result.push(mapStructureProduct(deck,rows,includeInactive));
 }
 return result;
}
function mapStructureProduct(deck, rows, includeInactive=false) {
 const mainCount=rows.filter(row=>row.deck_section==='main').reduce((n,row)=>n+Number(row.quantity),0);
 const extraCount=rows.filter(row=>row.deck_section==='extra').reduce((n,row)=>n+Number(row.quantity),0);
 const availableCards=rows.filter(row=>Number(row.is_in_game)&&Number(row.sale_enabled)).reduce((n,row)=>n+Number(row.quantity),0);
 const total=mainCount+extraCount;
 const sections=new Map(rows.map(row=>[Number(row.id),row.deck_section]));
 const cards=aggregateStructureCards(rows.map(row=>mapPreviewCard({
   ...row,type:row.card_type,frameType:row.frame_type,imageUrl:row.image_url,level:row.level_value,
   rarity:row.stored_rarity||row.store_rarity,quantity:row.quantity
 }))).map(card=>({...card,section:sections.get(card.id)||'main'}));
 const active=Boolean(Number(deck.is_active));
 const product={id:Number(deck.id),slug:deck.slug,name:deck.name,subtitle:deck.subtitle,description:deck.description,
   priceCoins:Number(deck.price_coins),accent:deck.accent||'gold',emblem:'♜',sortOrder:Number(deck.sort_order),
   isActive:active,cardCount:total,mainCount,extraCount,availableCards,
   available:active&&mainCount>=40&&mainCount<=60&&extraCount<=15&&total===availableCards,
   contentsKnown:true,cards,missingCards:rows.filter(row=>!Number(row.is_in_game)||!Number(row.sale_enabled)).map(row=>row.name),
   coverCardId:deck.cover_card_id?Number(deck.cover_card_id):null,
   coverImage:deck.cover_image_url||deck.cover_image||rows.find(row=>row.image_url)?.image_url||null,
   coverImageUrl:deck.cover_image_url||null,
   deckboxImage:deck.deckbox_image_url||null,sleeveImage:deck.sleeve_image_url||null,
   cosmetics:structureRewards(deck).map(item=>({key:item.key,type:item.type,name:item.name,imageUrl:item.imageUrl})),
   previewCards:cards.slice(0,3)};
 if (includeInactive) product.cards=cards;
 return product;
}
async function getStructureForPurchase(connection, slug) {
 // A linha bloqueada serializa a compra com edições/exclusões do administrador.
 const [decks]=await connection.execute('SELECT * FROM shop_structure_decks WHERE slug=? AND is_active=TRUE FOR UPDATE',[slug]);
 if (!decks.length) errorStatus('Deck estrutural não encontrado ou retirado da loja.',404);
 const [rows]=await connection.execute(`SELECT sc.card_id,sc.quantity,sc.deck_section,sc.rarity,
   c.name,c.is_in_game,c.card_type,c.frame_type, (${SALE_ENABLED_LOCKED_SQL}) AS sale_enabled FROM shop_structure_deck_cards sc
   JOIN cards c ON c.id=sc.card_id WHERE sc.structure_id=? ORDER BY sc.deck_section,c.name,c.id FOR UPDATE`,[decks[0].id]);
 const main=rows.filter(row=>row.deck_section==='main').reduce((sum,row)=>sum+Number(row.quantity),0);
 const extra=rows.filter(row=>row.deck_section==='extra').reduce((sum,row)=>sum+Number(row.quantity),0);
 if (main<40||main>60||extra>15||rows.some(row=>!Number(row.is_in_game)||!Number(row.sale_enabled))) errorStatus('Deck estrutural temporariamente indisponível: lista incompleta ou carta desabilitada.',409);
 return {deck:decks[0],cards:rows};
}
async function readStructureCardRows(executor, cards) {
 if (!cards.length) return [];
 const ids=cards.map(c=>c.cardId);
 const [rows]=await executor.execute(`SELECT c.id,c.name,c.card_type,c.frame_type,c.is_in_game, ${STORE_RARITY_SQL} AS market_rarity FROM cards c WHERE c.id IN (${ids.map(()=>'?').join(',')})`,ids);
 validateStructureCardTypes(cards,rows);
 return rows;
}
async function writeStructureDeck(input, id=null) {
 const form=normalizeStructureForm(input);
 await seedStructuresIfNeeded();
 const connection=await pool.getConnection();
 try {
   await connection.beginTransaction();
   let deckId=id;
   if (id!==null) {
     const [found]=await connection.execute('SELECT id FROM shop_structure_decks WHERE id=? FOR UPDATE',[id]);
     if (!found.length) errorStatus('Deck estrutural não encontrado.',404);
   }
   const catalogRows=await readStructureCardRows(connection,form.cards);
   const marketRarities=new Map(catalogRows.map(row=>[Number(row.id),row.market_rarity||'common']));
   const savedRarities=new Map();
   if (id!==null) {
     const [original]=await connection.execute('SELECT card_id,rarity FROM shop_structure_deck_cards WHERE structure_id=?',[id]);
     for (const row of original) savedRarities.set(Number(row.card_id),row.rarity);
   }
   if (id===null) {
     const slug=`deck-${crypto.randomUUID().slice(0,12)}`;
     const [insert]=await connection.execute(`INSERT INTO shop_structure_decks
       (slug,name,subtitle,description,price_coins,cover_card_id,accent,sort_order,is_active,cover_image_url,deckbox_image_url,sleeve_image_url)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,[slug,form.name,form.subtitle,form.description,form.priceCoins,form.coverCardId,form.accent,form.sortOrder,form.isActive,form.coverImageUrl,form.deckboxImageUrl,form.sleeveImageUrl]);
     deckId=Number(insert.insertId);
   } else {
     await connection.execute(`UPDATE shop_structure_decks SET name=?,subtitle=?,description=?,price_coins=?,cover_card_id=?,accent=?,sort_order=?,is_active=?,cover_image_url=?,deckbox_image_url=?,sleeve_image_url=? WHERE id=?`,
       [form.name,form.subtitle,form.description,form.priceCoins,form.coverCardId,form.accent,form.sortOrder,form.isActive,form.coverImageUrl,form.deckboxImageUrl,form.sleeveImageUrl,id]);
   }
   await connection.execute('DELETE FROM shop_structure_deck_cards WHERE structure_id=?',[deckId]);
   for (const card of form.cards) await connection.execute(`INSERT INTO shop_structure_deck_cards
     (structure_id,card_id,quantity,deck_section,rarity) VALUES (?,?,?,?,?)`,
     [deckId,card.cardId,card.quantity,card.section,savedRarities.get(card.cardId)||marketRarities.get(card.cardId)||'common']);
   await connection.commit();
   return deckId;
 } catch(error) {await connection.rollback();throw error;} finally {connection.release();}
}
async function deleteStructureDeck(id) {
 await seedStructuresIfNeeded();
 const [result]=await pool.execute('DELETE FROM shop_structure_decks WHERE id=?',[id]);
 if (!result.affectedRows) errorStatus('Deck estrutural não encontrado.',404);
}
module.exports={ensureStructureTables,seedStructuresIfNeeded,listStructureDecks,getStructureForPurchase,writeStructureDeck,deleteStructureDeck,structureRewards};
