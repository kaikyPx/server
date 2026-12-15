'use strict';

/**
 * SQL predicates for the optional monster-subtype filters in the single-card
 * shop. The broad `monster` filter remains in shop.routes.js for compatibility.
 */
function buildMonsterSubtypePredicate(filter, alias = 'c') {
  const safeAlias = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(String(alias)) ? String(alias) : 'c';
  const cardType = `LOWER(COALESCE(${safeAlias}.card_type,''))`;
  const frameType = `LOWER(COALESCE(${safeAlias}.frame_type,''))`;
  const normalizedFilter = String(filter || '').toLowerCase();

  if (normalizedFilter === 'normal_monster') {
    // Covers Normal Monster, Normal Tuner Monster, and Normal Pendulum Monster.
    return `((${cardType} LIKE '%normal%monster%' OR ${frameType} IN ('normal','normal_pendulum')) AND ${cardType} NOT LIKE '%effect%')`;
  }

  if (normalizedFilter === 'effect_monster') {
    // Most effects explicitly say "Effect" in the type. Gemini, Spirit, Toon,
    // and Union are effect-bearing monster categories that may omit that word.
    const effectTypeChecks = [
      `${cardType} LIKE '%effect%'`,
      `${frameType} IN ('effect','effect_pendulum','ritual_pendulum')`,
      `${cardType} LIKE '%gemini monster%'`,
      `${cardType} LIKE '%spirit monster%'`,
      `${cardType} LIKE '%toon monster%'`,
      `${cardType} LIKE '%union monster%'`
    ];
    return `(${cardType} LIKE '%monster%' AND ${cardType} NOT LIKE '%normal%monster%' AND (${effectTypeChecks.join(' OR ')}))`;
  }

  return null;
}

module.exports = { buildMonsterSubtypePredicate };
