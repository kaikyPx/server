'use strict';
const ATTRIBUTES = Object.freeze({ FIRE:'Fogo', WATER:'Água', EARTH:'Terra', WIND:'Vento', LIGHT:'Luz', DARK:'Trevas', DIVINE:'Divino' });
function normalizeTournamentAttribute(value, category = 'special') {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !Object.hasOwn(ATTRIBUTES,value) || category !== 'special') {
    throw Object.assign(new Error('Selecione um atributo válido exclusivamente para torneios especiais.'), {status:400});
  }
  return value;
}
function validateTournamentAttribute(cards, attribute) {
  if (!attribute) return;
  normalizeTournamentAttribute(attribute);
  for (const card of cards) {
    const type = String(card.card_type ?? card.type ?? '').trim().toLowerCase();
    if (type === 'spell card' || type === 'trap card') continue;
    const actual = String(card.attribute_value ?? card.attribute ?? '').trim().toUpperCase();
    if (!type.includes('monster') || actual !== attribute) {
      throw Object.assign(new Error(`Torneio de atributo ${ATTRIBUTES[attribute]}: ${card.name || 'Carta desconhecida'} não é um monstro desse atributo. Apenas monstros de ${ATTRIBUTES[attribute]}, magias e armadilhas permitidas pela banlist podem compor o deck.`), {status:400});
    }
  }
}
module.exports = { ATTRIBUTES, normalizeTournamentAttribute, validateTournamentAttribute };
