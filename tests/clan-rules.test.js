'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const rules = require('../src/game/clan.rules');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');

test('clan membership capacity is exactly 10',()=>assert.equal(rules.MAX_CLAN_MEMBERS,10));
test('leader and vice leaders can distribute resources; other roles cannot',()=>{
  assert.equal(rules.hasPermission('leader','distribute_coins'),true);
  assert.equal(rules.hasPermission('vice_leader','distribute_chips'),true);
  assert.equal(rules.hasPermission('officer','distribute_coins'),false);
  assert.equal(rules.hasPermission('member','view_vault'),false);
  assert.equal(rules.hasPermission('recruit','manage_roles'),false);
});
test('only leader/vice can promote, with vice unable to edit leadership roles',()=>{
  assert.equal(rules.canPromote('leader','member','vice_leader'),true);
  assert.equal(rules.canPromote('vice_leader','member','officer'),true);
  assert.equal(rules.canPromote('vice_leader','member','vice_leader'),false);
  assert.equal(rules.canPromote('officer','member','member'),false);
});
test('10 percent contributions are bonus amounts and rounded down',()=>{
  assert.equal(rules.contributionFor(100),10);
  assert.equal(rules.contributionFor(29),2);
  assert.equal(rules.contributionFor(0),0);
  assert.equal(rules.contributionFor(-5),0);
});
test('clan migration contains member uniqueness, treasury, roles, history and trophies',()=>{
  const sql=read('database/migrations/011_clans_guilds.sql');
  for(const token of ['CREATE TABLE IF NOT EXISTS clans','coins_vault','chips_vault','rating_points','CREATE TABLE IF NOT EXISTS clan_members',"'leader','vice_leader','officer','member','recruit'",'CREATE TABLE IF NOT EXISTS clan_vault_transactions','CREATE TABLE IF NOT EXISTS clan_trophies','UNIQUE KEY uq_clan_member_user (user_id)']) assert.ok(sql.includes(token),`missing ${token}`);
});
test('ranked duel results update clan points and bonus coins without subtracting user reward',()=>{
  const source=read('src/sockets/duel.socket.js');
  assert.match(source,/UPDATE clans SET rating_points=rating_points\+\?/);
  assert.match(source,/Math\.floor\(Math\.max\(0, coinChanges\[userId\]\) \* 0\.10\)/);
  assert.match(source,/UPDATE clans SET coins_vault=coins_vault\+\?/);
  assert.match(source,/UPDATE users SET rating=\?, coins=coins\+\?, tournament_chips=tournament_chips\+\?/);
});
test('tournament chips contribute bonus to clan vault and champion earns clan trophy',()=>{
  const source=read('src/services/tournament.service.js');
  assert.match(source,/Math\.floor\(Math\.max\(0, Number\(prize\.chips \|\| 0\)\) \* 0\.10\)/);
  assert.match(source,/INSERT INTO clan_vault_transactions/);
  assert.match(source,/INSERT IGNORE INTO clan_trophies/);
});
test('clan API enforces same-clan membership, role permissions and distribution transaction',()=>{
  const source=read('src/routes/clans.routes.js');
  assert.match(source,/Number\(member\.clan_id\) !== Number\(clanId\)/);
  assert.match(source,/requirePermission\(req\.user\.id,permission,cn,clanId\)/);
  assert.match(source,/UPDATE users SET \$\{userField\}=\$\{userField\}\+\?/);
  assert.match(source,/MAX_CLAN_MEMBERS/);
});
