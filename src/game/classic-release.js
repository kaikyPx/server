'use strict';

const CLASSIC_CUTOFF = '2003-12-31';

function validReleaseDate(value) {
  const date = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (date < '1900-01-01' || date > '2099-12-31') return null;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return null;
  return date;
}

function isClassicCard(card, cutoff = CLASSIC_CUTOFF) {
  if (!card || !Array.isArray(card.misc_info)) return false;
  const date = validReleaseDate(card.misc_info[0]?.tcg_date);
  if (!date || date > cutoff) return false;
  const type = String(card.type || '');
  // Tokens e Skill Cards não fazem parte do pool jogável clássico do TCG.
  if (/\btoken\b|skill card|rush duel|maximum monster/i.test(type)) return false;
  return true;
}

module.exports = { CLASSIC_CUTOFF, validReleaseDate, isClassicCard };
