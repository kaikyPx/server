'use strict';
// Seasons are calendar quarters in UTC. Never mutate the permanent rating, and
// never declare a scheduled reset of prizes or rating without an admin policy.
const FIRST_YEAR = 2026;
function seasonForDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (!Number.isFinite(d.getTime())) throw new TypeError('Data de temporada inválida');
  const year = d.getUTCFullYear(), quarter = Math.floor(d.getUTCMonth() / 3) + 1;
  return seasonFromCode(`${year}-Q${quarter}`);
}
function seasonFromCode(code) {
  const match = /^(20\d{2})-Q([1-4])$/.exec(String(code));
  if (!match) return null;
  const year = Number(match[1]), quarter = Number(match[2]);
  if (year < FIRST_YEAR || year > 2099) return null;
  const start = new Date(Date.UTC(year, (quarter - 1) * 3, 1));
  const end = new Date(Date.UTC(year, quarter * 3, 1));
  return { id: `${year}-Q${quarter}`, name: `Temporada ${quarter}/${year}`,
    start: start.toISOString().slice(0, 19).replace('T', ' '),
    end: end.toISOString().slice(0, 19).replace('T', ' '),
    startAt: start.toISOString(), endAt: end.toISOString(),
    startEpoch: Math.floor(start.getTime()/1000), endEpoch: Math.floor(end.getTime()/1000) };
}
function recentSeasons(now = new Date(), count = 8) {
  const current = seasonForDate(now);
  const [year, quarter] = [Number(current.id.slice(0, 4)), Number(current.id.slice(-1))];
  const result = [];
  for (let index = 0; index < Math.min(12, Math.max(1, count)); index++) {
    const q0 = year * 4 + quarter - 1 - index;
    const y = Math.floor(q0 / 4), q = q0 % 4 + 1;
    if (y < FIRST_YEAR) break;
    result.push(seasonFromCode(`${y}-Q${q}`));
  }
  return result;
}
function safeSeason(code, now = new Date()) {
  const options = recentSeasons(now, 12);
  return options.find(s => s.id === code) || null;
}
module.exports = { seasonForDate, seasonFromCode, recentSeasons, safeSeason };
