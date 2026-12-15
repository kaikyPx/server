'use strict';
const { pool } = require('../config/database');
const { parseTournamentBanlist } = require('../game/tournament-banlist');
let initialized = false;
let initializing = null;
async function ensureTournamentBanlist() {
  if (initialized) return;
  if (!initializing) initializing = pool.execute(`CREATE TABLE IF NOT EXISTS tournament_banlists (
    tournament_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    rules_json JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_tournament_banlist_tournament FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`).then(() => { initialized = true; }).finally(() => { initializing = null; });
  return initializing;
}
async function loadTournamentBanlist(executor, tournamentId) {
  await ensureTournamentBanlist();
  const [rows] = await executor.execute('SELECT rules_json FROM tournament_banlists WHERE tournament_id=?', [tournamentId]);
  return parseTournamentBanlist(rows[0]?.rules_json);
}
module.exports = { ensureTournamentBanlist, loadTournamentBanlist };
