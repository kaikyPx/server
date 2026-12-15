'use strict';
function roundPercent(wins, games) { return games ? Math.round((Number(wins) / Number(games)) * 1000) / 10 : 0; }
function rankedWinStreak(rows, userId) {
  let current = 0, best = 0;
  for (const row of rows.slice().reverse()) {
    if (!Number(row.ranked)) continue;
    if (Number(row.winner_id) === Number(userId) && row.winner_id != null) { current++; best = Math.max(best, current); }
    else current = 0;
  }
  let ongoing = 0;
  for (const row of rows) {
    if (!Number(row.ranked)) continue;
    if (row.winner_id == null || Number(row.winner_id) !== Number(userId)) break;
    ongoing++;
  }
  return { current: ongoing, bestRecent: best, sampleLimit: rows.length };
}
function summaryFromRows(rows, streak) {
  const response = { ranked: {games:0,wins:0,losses:0,draws:0}, casual: {games:0,wins:0,losses:0,draws:0}, streak };
  for (const row of rows) {
    const key = Number(row.ranked) ? 'ranked' : 'casual';
    const games = Number(row.games || 0), wins = Number(row.wins || 0), losses = Number(row.losses || 0), draws=Number(row.draws || 0);
    response[key] = {games,wins,losses,draws,winRate:roundPercent(wins,games),
      avgMinutes: row.avg_minutes == null ? null : Math.round(Number(row.avg_minutes) * 10) / 10};
  }
  for (const key of ['ranked','casual']) if (response[key].winRate === undefined) response[key].winRate = 0;
  return response;
}
function detailedMatch(row, userId) {
  const mineFirst = Number(row.player1Id) === Number(userId);
  const winnerId = row.winnerId == null ? null : Number(row.winnerId);
  const points = mineFirst ? row.ratingChangeP1 : row.ratingChangeP2;
  const ratingBefore = mineFirst ? row.ratingBeforeP1 : row.ratingBeforeP2;
  return { id:Number(row.id), isBot:Boolean(Number(row.isBot)), opponentId:!Number(row.isBot) && Number.isSafeInteger(Number(row.opponentId)) && Number(row.opponentId)>0 ? Number(row.opponentId) : null, opponentName:String(row.opponentName || 'Duelista'),
    ranked:Boolean(Number(row.ranked)), result: winnerId == null ? 'draw' : winnerId === Number(userId) ? 'win' : 'loss',
    pointsChange:Number(row.resultApplied) && points != null && Number(row.ranked) ? Number(points) : null,
    ratingBefore:Number(row.resultApplied) && ratingBefore != null && Number(row.ranked) ? Number(ratingBefore) : null,
    startedAt:row.startedAt || null, finishedAt:row.finishedAt || null,
    durationMinutes: row.durationMinutes == null ? null : Math.max(0,Number(row.durationMinutes)),
    // Deliberately no cards, private event payloads, deck contents or socket IDs.
  };
}
module.exports = { roundPercent, rankedWinStreak, summaryFromRows, detailedMatch };
