'use strict';
// Catálogo fechado no servidor: IDs, preços e aparência nunca vêm do navegador.
const ITEMS = Object.freeze([
  {key:'deckbox_millennium_shield', type:'deckbox', name:'Deck Box Escudo do Milênio', price:5000, priceDiamonds:0, preview:'▣', imageUrl:'/assets/cosmetics/millennium_shield.webp', sortOrder:10},
  {key:'deckbox_dark_magician', type:'deckbox', name:'Deck Box Mago Negro', price:7500, priceDiamonds:0, preview:'▣', imageUrl:'/assets/cosmetics/dark_magician.webp', sortOrder:15},
  {key:'deckbox_dark_magician_girl', type:'deckbox', name:'Deck Box Pequena Maga Negra', price:7500, priceDiamonds:0, preview:'▣', imageUrl:'/assets/cosmetics/dark_magician_girl.webp', sortOrder:20},
  {key:'deckbox_slifer', type:'deckbox', name:'Deck Box Slifer', price:9500, priceDiamonds:0, preview:'𓂀', imageUrl:'/assets/cosmetics/slifer.webp', sortOrder:25},
  {key:'deckbox_obelisk', type:'deckbox', name:'Deck Box Obelisco', price:9500, priceDiamonds:0, preview:'𓂀', imageUrl:'/assets/cosmetics/obelisk.webp', sortOrder:30},
  {key:'deckbox_ra', type:'deckbox', name:'Deck Box Dragão Alado de Rá', price:9500, priceDiamonds:0, preview:'𓂀', imageUrl:'/assets/cosmetics/ra.webp', sortOrder:35},
  {key:'sleeve_millennium_eye', type:'sleeve', name:'Sleeves Olho do Milênio', price:5000, priceDiamonds:0, preview:'✧', imageUrl:'/assets/cosmetics/millennium_eye_sleeve.jpg', sortOrder:40},
  {key:'sleeve_uchiha_bloodline', type:'sleeve', name:'Sleeves Linhagem Uchiha', price:6500, priceDiamonds:0, preview:'✦', imageUrl:'/assets/cosmetics/uchiha_bloodline_sleeve.jpg', sortOrder:45},
  {key:'playmat_dark_magician', type:'playmat', name:'Playmat Mago Negro', price:12000, priceDiamonds:0, preview:'𓆣', imageUrl:'/assets/cosmetics/dark_magician_playmat.webp', sortOrder:50},
  {key:'playmat_nine_tails', type:'playmat', name:'Playmat Nove Caudas', price:12000, priceDiamonds:0, preview:'◈', imageUrl:'/assets/cosmetics/nine_tails_playmat.webp', sortOrder:55},
  {key:'frame_blue_eyes', type:'frame', name:'Moldura Olhos Azuis', price:7500, priceDiamonds:0, preview:'◇', imageUrl:'/assets/cosmetics/moldura_blue_eyes.webp', sortOrder:60},
  {key:'frame_dark_magician_girl', type:'frame', name:'Moldura Pequena Maga Negra', price:7500, priceDiamonds:0, preview:'⬡', imageUrl:'/assets/cosmetics/moldura_dark_magician_girl.webp', sortOrder:65},
  {key:'frame_founder_mtd', type:'frame', name:'Moldura Fundador MTD', price:0, priceDiamonds:2500, preview:'👑', imageUrl:'/assets/cosmetics/frame_founder_mtd.png', sortOrder:85},
  {key:'color_silver', type:'color', name:'Nickname Prata', price:4000, priceDiamonds:0, preview:'A', colorHex:'#e0e9ff', sortOrder:90},
  {key:'color_violet', type:'color', name:'Nickname Ametista', price:5000, priceDiamonds:0, preview:'A', colorHex:'#cb9cff', sortOrder:100},
  {key:'color_cyan', type:'color', name:'Nickname Ciano', price:5000, priceDiamonds:0, preview:'A', colorHex:'#83e7ff', sortOrder:110},
  {key:'color_gold', type:'color', name:'Nickname Dourado', price:6000, priceDiamonds:0, preview:'A', colorHex:'#f9d582', sortOrder:120}
]);
const RENAME_PRICE = 15000;
const KEYS = new Map(ITEMS.map(item => [item.key,item]));
const EQUIPMENT_COLUMNS = Object.freeze({deckbox:'deckbox_key',sleeve:'sleeve_key',playmat:'playmat_key',frame:'frame_key',color:'nickname_color'});
// Banco configurável no Pegasus. A lista original permanece como seed e fallback de compatibilidade.
const TYPES = Object.freeze(Object.keys(EQUIPMENT_COLUMNS));
const DEFAULT_ART = Object.freeze(Object.fromEntries(ITEMS.filter(item=>item.imageUrl).map(item=>[item.key,item.imageUrl])));
const DEFAULT_COLORS = Object.freeze(Object.fromEntries(ITEMS.filter(item=>item.colorHex).map(item=>[item.key,item.colorHex])));
const DYNAMIC_KEYS = new Map();
const isEquipableKey = (key,type) => KEYS.get(key)?.type===type || DYNAMIC_KEYS.get(key)===type;
function registerCatalogItem(item){if(validKey(item.key) && TYPES.includes(item.type) && item.key.startsWith(item.type+'_')) DYNAMIC_KEYS.set(item.key,item.type)}
const validKey = key => typeof key==='string' && /^[a-z][a-z0-9_]{2,63}$/.test(key);
const validAsset = url => typeof url==='string' && /^\/(?:uploads\/cosmetics\/[a-zA-Z0-9_-]+\.(?:png|webp|jpe?g)|assets\/cosmetics\/[a-z0-9_-]+\.(?:png|webp|jpe?g|svg))$/.test(url);
function normalizeCatalogItem(row){
 const storedUrl=validAsset(row.image_url)?row.image_url:null;
 const fallbackUrl=DEFAULT_ART[row.item_key]||null;
 const normalizedUrl=storedUrl||fallbackUrl;
 const fallbackColor=DEFAULT_COLORS[row.item_key]||null;
 const item={key:row.item_key,type:row.type,name:row.name,price:Number(row.price_coins),priceDiamonds:Number(row.price_diamonds),preview:row.preview||'✦',imageUrl:normalizedUrl,colorHex:/^#[a-fA-F0-9]{6}$/.test(String(row.color_hex||''))?row.color_hex:fallbackColor,active:Boolean(Number(row.is_active)),exclusive:Boolean(Number(row.is_exclusive||0)),createdAt:row.created_at||null,sortOrder:Number(row.sort_order||0)};
 return item;
}
async function ensureCatalogSeed(connection=null){
 const db=connection||require('../config/database').pool;
 const sql=`INSERT IGNORE INTO game_cosmetic_catalog (item_key,type,name,price_coins,price_diamonds,preview,image_url,color_hex,is_active,sort_order) VALUES ${ITEMS.map(()=>'(?,?,?,?,?,?,?,?,?,?)').join(',')}`;
 const params=[];
 for(const item of ITEMS){
  params.push(item.key,item.type,item.name,Number(item.price||0),Number(item.priceDiamonds||0),item.preview||'✦',item.imageUrl||null,item.colorHex||null,1,Number(item.sortOrder||100));
 }
 await db.execute(sql,params);
 for(const item of ITEMS) registerCatalogItem(item);
}
async function listItems(connection=null, all=false) {
 const db=connection||require('../config/database').pool;
 await ensureCatalogSeed(db);
 const [rows]=await db.execute(`SELECT item_key,type,name,price_coins,price_diamonds,preview,image_url,color_hex,is_active,is_exclusive,created_at,sort_order FROM game_cosmetic_catalog ${all?'':'WHERE is_active=1'} ORDER BY sort_order ASC,item_key ASC`);
 const items=rows.map(normalizeCatalogItem);for(const item of items)registerCatalogItem(item);return items;
}
module.exports = {ITEMS, KEYS, EQUIPMENT_COLUMNS, RENAME_PRICE,TYPES,DEFAULT_ART,DEFAULT_COLORS,validKey,validAsset,listItems,normalizeCatalogItem,isEquipableKey,registerCatalogItem,ensureCatalogSeed};
