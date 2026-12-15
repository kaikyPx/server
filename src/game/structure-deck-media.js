'use strict';
const crypto = require('node:crypto');
const COVER = /^\/uploads\/booster-covers\/[a-f0-9]{32}\.(?:png|jpg|webp)$/;
const COSMETIC = /^\/uploads\/cosmetics\/[a-f0-9-]{36}\.(?:png|jpg|webp)$/;
function normalizeMediaUrl(value, kind){
  if (value == null || value === '') return null;
  if(typeof value !== 'string' || value.length > 250 || !(kind === 'cover' ? COVER : COSMETIC).test(value)){
    const e = new Error('Imagem inválida. Envie PNG, JPG ou WebP pelo painel Pegasus.'); e.status=400; throw e;
  }
  return value;
}
// O hash faz cada edição gerar uma recompensa nova. Os cosméticos adquiridos
// anteriormente continuam com sua imagem original, mesmo se o admin atualizar o deck.
function rewardForImage(structureId, kind, imageUrl, deckName){
  if(!imageUrl) return null;
  if(!Number.isSafeInteger(Number(structureId)) || Number(structureId)<=0 || !['deckbox','sleeve'].includes(kind)) throw new Error('Dados inválidos.');
  normalizeMediaUrl(imageUrl,kind);
  const hash=crypto.createHash('sha256').update(imageUrl).digest('hex').slice(0,12);
  return {key:`${kind}_sd${structureId}_${hash}`,type:kind,imageUrl,
    name:`${kind==='deckbox'?'Deckbox':'Verso de carta'} — ${String(deckName||'Deck estrutural').slice(0,65)}`};
}
function structureRewards(deck){
  return [rewardForImage(Number(deck.id), 'deckbox', deck.deckbox_image_url||deck.deckboxImage,deck.name),
    rewardForImage(Number(deck.id), 'sleeve', deck.sleeve_image_url||deck.sleeveImage,deck.name)].filter(Boolean);
}
module.exports={normalizeMediaUrl,rewardForImage,structureRewards};
