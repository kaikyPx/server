const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

test('servidor credita as duas recompensas em transação e usa result_applied contra duplicação', () => {
  const socket = read('src/sockets/duel.socket.js');
  assert.match(socket, /SELECT player1_id, player2_id, ranked, result_applied, tournament_match_id FROM duels WHERE id=\? FOR UPDATE/);
  assert.match(socket, /if \(Number\(duel\.result_applied\)\)/);
  assert.match(socket, /UPDATE users SET rating=\?, coins=coins\+\?, tournament_chips=tournament_chips\+\? WHERE id=\?/);
  assert.match(socket, /tournamentChipsEarned/);
  assert.match(socket, /INSERT INTO user_economy_log/);
  assert.match(socket, /result_applied=TRUE/);
  assert.match(socket, /patentBefore: patentForRating/);
  assert.match(read('src/game/duel.engine.js'), /resultReward: game\.resultRewards/);
});
