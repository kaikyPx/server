'use strict';
const { normalizeYugiCardName } = require('./starter-deck-yugi');
const {normalizeMediaUrl} = require('./structure-deck-media');
const ALLOWED_ACCENTS = Object.freeze(['gold', 'blue', 'violet', 'red', 'green']);
function bad(message) { const error = new Error(message); error.status = 400; throw error; }
function normalizeStructureForm(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) bad('Dados do deck inválidos.');
  const name = String(input.name || '').trim();
  const subtitle = String(input.subtitle || '').trim();
  const description = String(input.description || '').trim();
  const price = Number(input.priceCoins);
  const sortOrder = Number(input.sortOrder ?? 0);
  const coverCardId = input.coverCardId == null || input.coverCardId === '' ? null : Number(input.coverCardId);
  const accent = String(input.accent || 'gold').trim();
  const coverImageUrl=normalizeMediaUrl(input.coverImageUrl,'cover');
  const deckboxImageUrl=normalizeMediaUrl(input.deckboxImageUrl,'deckbox');
  const sleeveImageUrl=normalizeMediaUrl(input.sleeveImageUrl,'sleeve');
  if (name.length < 3 || name.length > 80) bad('O nome deve ter entre 3 e 80 caracteres.');
  if (subtitle.length > 130 || description.length > 800) bad('Texto do deck excede o tamanho permitido.');
  if (!Number.isSafeInteger(price) || price < 0 || price > 10000000) bad('O preço em Ouro é inválido.');
  if (!Number.isSafeInteger(sortOrder) || Math.abs(sortOrder) > 10000) bad('A ordem é inválida.');
  if (coverCardId !== null && (!Number.isSafeInteger(coverCardId) || coverCardId <= 0)) bad('Carta de capa inválida.');
  if (!ALLOWED_ACCENTS.includes(accent)) bad('Cor do deck inválida.');
  if (!Array.isArray(input.cards) || input.cards.length > 75) bad('A lista de cartas deve ter até 75 entradas.');
  const ids = new Set(), cards = [];
  let main = 0, extra = 0;
  for (const raw of input.cards) {
    const cardId = Number(raw?.cardId ?? raw?.id);
    const quantity = Number(raw?.quantity);
    const section = String(raw?.section || 'main');
    if (!Number.isSafeInteger(cardId) || cardId <= 0 || ids.has(cardId)) bad('Carta inválida ou repetida na lista.');
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 3) bad('Cada carta deve ter de 1 a 3 cópias.');
    if (!['main', 'extra'].includes(section)) bad('Seção do deck inválida.');
    ids.add(cardId); cards.push({cardId, quantity, section});
    if (section === 'main') main += quantity; else extra += quantity;
  }
  if (main > 60 || extra > 15) bad('O Main Deck aceita até 60 cartas; o Extra Deck, até 15.');
  const isActive = input.isActive === true;
  if (isActive && main < 40) bad('Para publicar na loja, o Main Deck precisa ter de 40 a 60 cartas.');
  if (coverCardId && !ids.has(coverCardId)) bad('A capa precisa ser uma das cartas do deck.');
  return {name, subtitle, description, priceCoins:price, sortOrder, accent, coverCardId, coverImageUrl, deckboxImageUrl, sleeveImageUrl, isActive, cards, mainCount:main, extraCount:extra};
}
function validateStructureCardTypes(cards, catalogRows) {
  const rowsById = new Map(catalogRows.map(row => [Number(row.id), row]));
  const namedCopies = new Map();
  for (const item of cards) {
    const row = rowsById.get(item.cardId);
    if (!row || !Number(row.is_in_game)) bad(`Carta ${item.cardId} ausente ou não habilitada no motor.`);
    const type = String(row.card_type || '').toLowerCase();
    const frame = String(row.frame_type || '').toLowerCase();
    const isExtra = /fusion|synchro|xyz|link/.test(frame) || /fusion|synchro|xyz|link monster/.test(type);
    if (isExtra && item.section !== 'extra') bad(`${row.name} pertence ao Extra Deck.`);
    if (!isExtra && item.section === 'extra') bad(`${row.name} não pertence ao Extra Deck.`);
    const key = normalizeYugiCardName(row.name);
    const total = (namedCopies.get(key) || 0) + item.quantity;
    if (total > 3) bad(`O deck excede o limite de 3 cópias para ${row.name}.`);
    namedCopies.set(key, total);
  }
}
module.exports = { normalizeStructureForm, validateStructureCardTypes, ALLOWED_ACCENTS };
