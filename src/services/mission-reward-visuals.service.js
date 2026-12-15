'use strict';
// Dados de apresentação do catálogo, nunca recebidos do navegador e sem impacto no resgate.
const {DEFAULT_ART} = require('../game/cosmetics.catalog');
const PACK_ART = Object.freeze({
  'legend-of-blue-eyes':'/assets/packs/metaduel-lob-blue-eyes-pack.jpg',
  'metal-raiders':'/assets/packs/metaduel-mrd-pack.jpg',
  'spell-ruler':'/assets/packs/metaduel-spell-ruler-pack.jpg',
  'tournament-pack-1st-season':'/assets/packs/metaduel-tournament-pack.jpg'
});
const FALLBACK = '/assets/metaduel-emblem.svg';
function safeArt(input) {
  const src=String(input||'').trim();
  if (/^https:\/\/[a-z0-9.-]+(?:[:][0-9]+)?\//i.test(src)) return src;
  if (/^\/(?:assets|uploads)\/[a-zA-Z0-9_./%-]+$/.test(src) && !src.includes('..')) return src;
  return null;
}
async function addRewardVisuals(connection, missions) {
  if (!missions.length) return missions;
  const keys=[...new Set(missions.flatMap(m=>m.reward.cosmetics||[]))];
  const cardIds=[...new Set(missions.flatMap(m=>(m.reward.cards||[]).map(card=>Number(card.cardId))))];
  const slugs=[...new Set(missions.map(m=>m.reward.packSlug).filter(Boolean))];
  async function get(sql,values) { const [rows]=await connection.execute(sql,values); return rows; }
  const [cosmetics,cards,packs]=await Promise.all([
    keys.length?get(`SELECT item_key,name,image_url FROM game_cosmetic_catalog WHERE item_key IN (${keys.map(()=>'?').join(',')})`,keys):[],
    cardIds.length?get(`SELECT id,name,image_url FROM cards WHERE id IN (${cardIds.map(()=>'?').join(',')})`,cardIds):[],
    slugs.length?get(`SELECT slug,name,cover_image_url FROM card_packs WHERE slug IN (${slugs.map(()=>'?').join(',')})`,slugs):[]
  ]);
  const byCosmetic=new Map(cosmetics.map(c=>[c.item_key,c]));
  const byCard=new Map(cards.map(c=>[Number(c.id),c]));
  const byPack=new Map(packs.map(p=>[p.slug,p]));
  return missions.map(m=>{
    const visuals=[];const reward=m.reward;
    if(reward.packSlug){
      const pack=byPack.get(reward.packSlug);
      visuals.push({type:'pack',label:pack?.name||reward.packSlug,imageUrl:safeArt(pack?.cover_image_url)||PACK_ART[reward.packSlug]||FALLBACK,quantity:Number(reward.packQuantity||1)});
    }
    for(const random of reward.randomCards||[]) {
      const slug=String(random.rarity).replace(/ /g,'-');
      visuals.push({type:'random-card',label:`Carta aleatória ${random.rarity}`,imageUrl:`/assets/rewards/random-${slug}.svg`,quantity:Number(random.quantity)});
    }
    for(const key of reward.cosmetics||[]) {
      const cosmetic=byCosmetic.get(key);
      visuals.push({type:'cosmetic',label:cosmetic?.name||key,imageUrl:safeArt(cosmetic?.image_url)||DEFAULT_ART[key]||FALLBACK,quantity:1});
    }
    for(const card of reward.cards||[]) {
      const definition=byCard.get(Number(card.cardId));
      visuals.push({type:'card',label:definition?.name||`Carta ${card.cardId}`,imageUrl:safeArt(definition?.image_url)||FALLBACK,quantity:Number(card.quantity||1)});
    }
    return {...m,rewardVisuals:visuals};
  });
}
module.exports={safeArt,addRewardVisuals};
