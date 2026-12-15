'use strict';

// Cada resgate avança um dia do ciclo (dias sem login não queimam recompensas).
// Dias de boosters entregam exclusivamente cartas do pack, sem Ouro.
// Nos demais dias são concedidos 3.000 Ouro, incluindo os marcos de Diamantes.
const DAILY_GOLD = 3000;
const DAYS_PER_CYCLE = 30;
const REWARD_TIME_ZONE = 'America/Fortaleza';
const PACK_BY_DAY = Object.freeze({
  1: 'legend-of-blue-eyes', 6: 'metal-raiders',
  8: 'legend-of-blue-eyes', 13: 'spell-ruler',
  15: 'legend-of-blue-eyes', 20: 'metal-raiders',
  22: 'legend-of-blue-eyes', 27: 'spell-ruler',
  30: 'tournament-pack-1st-season'
});
const DIAMOND_DAYS = new Set([7, 14, 21, 28]);
const PACK_LABELS = Object.freeze({
  'legend-of-blue-eyes': 'Legend of Blue Eyes White Dragon',
  'metal-raiders': 'Metal Raiders',
  'spell-ruler': 'Spell Ruler',
  'tournament-pack-1st-season': 'Tournament Pack: 1st Season'
});

function rewardForDay(day) {
  if (!Number.isInteger(day) || day < 1 || day > DAYS_PER_CYCLE) throw new RangeError('Dia de recompensa inválido.');
  const packSlug = PACK_BY_DAY[day] || null;
  return Object.freeze({
    day,
    coins: packSlug ? 0 : DAILY_GOLD,
    extraGold: 0,
    diamonds: DIAMOND_DAYS.has(day) ? 20 : 0,
    packSlug,
    packName: packSlug ? PACK_LABELS[packSlug] : null
  });
}

function rewardCalendar() {
  return Array.from({ length: DAYS_PER_CYCLE }, (_unused, index) => rewardForDay(index + 1));
}

function nextRewardDay(lastDay) {
  const day = Number(lastDay);
  return Number.isInteger(day) && day >= 1 && day < DAYS_PER_CYCLE ? day + 1 : 1;
}

function dayKey(date = new Date(), timezone = REWARD_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date);
  const fields = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

module.exports = { DAILY_GOLD, DAYS_PER_CYCLE, REWARD_TIME_ZONE, rewardForDay, rewardCalendar, nextRewardDay, dayKey, PACK_LABELS };
