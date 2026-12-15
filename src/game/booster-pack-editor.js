'use strict';
const {RARITIES} = require('./card-rarity-editor');

function bad(message) { const error=new Error(message);error.status=400;throw error; }
function integer(value, min, max, label) {
  if (value === '' || value == null || typeof value === 'boolean' || !Number.isSafeInteger(Number(value)) || Number(value)<min || Number(value)>max)
    bad(`${label} deve ser um número inteiro entre ${min} e ${max}.`);
  return Number(value);
}
function validCoverUrl(value) {
  const url=String(value??'').trim();
  if (!url) return null;
  if (/^\/assets\/packs\/[a-z0-9][a-z0-9-]*\.(?:jpe?g|png|webp|svg)$/i.test(url)) return url;
  if (/^\/uploads\/booster-covers\/[a-f0-9]{32}\.(?:png|jpg|webp)$/.test(url)) return url;
  if (/^https:\/\/images\.ygoprodeck\.com\/images\/cards\/[0-9]+\.jpg$/.test(url)) return url;
  bad('A capa deve ser uma imagem local do jogo, um upload de booster ou uma imagem oficial do YGOPRODeck.');
}
function normalizeBoosterDraft(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) bad('Dados de booster inválidos.');
  const name=String(payload.name??'').trim();
  const description=String(payload.description??'').trim();
  if (!name || name.length>150) bad('Informe um nome com até 150 caracteres.');
  if (description.length>1000) bad('A descrição deve conter até 1000 caracteres.');
  const priceCurrency=payload.priceCurrency;
  if (!['coins','tournament_chips'].includes(priceCurrency)) bad('Selecione Ouro ou Chips de Torneio.');
  const price=integer(payload.price,1,10000000,'Preço');
  const cardsPerPack=integer(payload.cardsPerPack,1,50,'Cartas por booster');
  const sortOrder=integer(payload.sortOrder,-10000,10000,'Ordem da loja');
  if (typeof payload.isActive!=='boolean') bad('Estado de publicação inválido.');
  if (!Array.isArray(payload.cards) || payload.cards.length>400) bad('Informe no máximo 400 cartas diferentes por booster.');
  const seen=new Set();
  const cards=payload.cards.map((raw,index)=>{
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad(`Carta ${index+1} inválida.`);
    const id=integer(raw.id,1,Number.MAX_SAFE_INTEGER,'ID da carta');
    if (seen.has(id)) bad(`A carta ${id} está duplicada no booster.`);
    seen.add(id);
    if (!RARITIES.includes(raw.rarity)) bad(`Raridade inválida para a carta ${id}.`);
    return {id,rarity:raw.rarity,weight:integer(raw.weight,1,1000000,`Peso da carta ${id}`)};
  });
  if (payload.isActive && !cards.length) bad('Adicione cartas aprovadas antes de publicar o booster.');
  return {
    name,description,priceCurrency,
    priceCoins:priceCurrency==='coins'?price:0,
    priceTournamentChips:priceCurrency==='tournament_chips'?price:0,
    cardsPerPack,sortOrder,isActive:payload.isActive,
    coverImageUrl:validCoverUrl(payload.coverImageUrl),cards
  };
}
function slugifyBooster(name) {
  const slug=String(name).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,65).replace(/-$/,'');
  return slug||'booster';
}
module.exports={normalizeBoosterDraft,slugifyBooster,validCoverUrl};
