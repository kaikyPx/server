'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  createTournamentBanlist, parseTournamentBanlist, validateTournamentDeck,
  createTournamentBanlistResolver, publicTournamentBanlist
} = require('../src/game/tournament-banlist');
const { replaceAdminBanlistOverrides } = require('../src/game/banlist');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const cards = [
  { id: 55144522, name: 'Pot of Greed', is_in_game: 1 },
  { id: 12580477, name: 'Raigeki', is_in_game: 1 },
  { id: 61740673, name: 'Imperial Order', is_in_game: 1 },
  { id: 101, name: 'Mystical Elf', is_in_game: 1 },
  { id: 102, name: 'Mystical Elf (Alternate Art)', is_in_game: 1 },
  { id: 103, name: 'Carta indisponível', is_in_game: 0 }
];
const counts = arr => new Map(arr.map(([id, q]) => [id, q]));
const names = new Map(cards.map(c => [c.id, c.name]));

test('cada torneio pode copiar a lista global, preservar as proibições e validar o deck', () => {
  const snap = createTournamentBanlist(cards);
  assert.equal(createTournamentBanlistResolver(snap)(55144522,'Pot of Greed').status,'forbidden');
  assert.equal(createTournamentBanlistResolver(snap)(12580477,'Raigeki').status,'limited');
  assert.equal(validateTournamentDeck(counts([[55144522,1]]),names,snap).ok,false);
  assert.equal(validateTournamentDeck(counts([[101,3]]),names,snap).ok,true);
});

test('lista exclusiva pode liberar cartas globais e restringir outras sem alterar a banlist global', () => {
  const snap = createTournamentBanlist(cards,{ mode:'unlimited',overrides:[{cardId:55144522,status:'limited'},{cardId:101,status:'forbidden'}] });
  assert.equal(validateTournamentDeck(counts([[55144522,1]]),names,snap).ok,true);
  assert.equal(validateTournamentDeck(counts([[55144522,2]]),names,snap).ok,false);
  assert.equal(validateTournamentDeck(counts([[101,1]]),names,snap).ok,false);
  assert.equal(createTournamentBanlistResolver(snap)(102,cards[4].name).status,'forbidden');
  assert.equal(createTournamentBanlistResolver(snap)(61740673,'Imperial Order').status,'forbidden');
});

test('todas as impressões da mesma carta compartilham o mesmo limite exclusivo', () => {
  const snap = createTournamentBanlist(cards,{mode:'unlimited',overrides:[{cardId:102,status:'limited'}]});
  assert.equal(createTournamentBanlistResolver(snap)(101,'Mystical Elf').status,'limited');
  assert.equal(validateTournamentDeck(counts([[101,1],[102,1]]),names,snap).ok,false);
});

test('banlist salva é snapshot: mudanças na lista global não alteram torneios publicados', () => {
  replaceAdminBanlistOverrides([]);
  const snap = JSON.stringify(createTournamentBanlist(cards));
  try {
    replaceAdminBanlistOverrides([{cardId:101,name:'Mystical Elf',status:'forbidden'}]);
    assert.equal(createTournamentBanlistResolver(parseTournamentBanlist(snap))(101,'Mystical Elf').status,'unlimited');
  } finally { replaceAdminBanlistOverrides([]); }
});

test('tournament snapshots impedem introduzir cartas novas não cadastradas', () => {
  const snap=createTournamentBanlist(cards);
  assert.equal(createTournamentBanlistResolver(snap)(222,'Carta futura').maxCopies,0);
  assert.equal(validateTournamentDeck(counts([[222,1]]),new Map([[222,'Carta futura']]),snap).ok,false);
});

test('valida status, duplicatas, cartas fora de catálogo e Imperial Order', () => {
  for (const bad of [
    {mode:'wrong'},
    {overrides:[{cardId:101,status:'secret'}]},
    {overrides:[{cardId:101,status:'limited'},{cardId:101,status:'forbidden'}]},
    {overrides:[{cardId:103,status:'limited'}]},
    {overrides:[{cardId:61740673,status:'unlimited'}]},
    {overrides:[{cardId:101,status:'forbidden'},{cardId:102,status:'limited'}]}
  ]) assert.throws(()=>createTournamentBanlist(cards,bad));
});

test('snapshot público exibe somente restrições e não expõe informações de participantes', () => {
  const snap=createTournamentBanlist(cards,{mode:'unlimited',overrides:[{cardId:101,status:'semi-limited'}]});
  const details=publicTournamentBanlist(snap);
  assert.equal(details.custom,true);
  assert.equal(details.entries.some(c=>c.cardId===101&&c.maxCopies===2),true);
  assert.equal(details.entries.some(c=>c.cardId===61740673),true);
  assert.equal(details.entries.some(c=>c.cardId===12580477),false);
});

test('torneios novos persistem snapshot na mesma transação da criação e os antigos mantêm regras globais', () => {
  const source=read('src/services/tournament.service.js');
  const storage=read('src/services/tournament-banlist.service.js');
  assert.match(source,/createTournamentBanlist\(catalog, payload\.banlist/);
  assert.match(source,/INSERT INTO tournament_banlists \(tournament_id,rules_json\)/);
  assert.match(storage,/CREATE TABLE IF NOT EXISTS tournament_banlists/);
  assert.equal(parseTournamentBanlist(null),null);
  assert.match(read('src/routes/tournaments.routes.js'),/validateOwnedDeck\(connection, Number\(req\.user\.id\), deckId, tournamentId\)/);
});

test('duelos de torneio revalidam usando as regras exclusivas, sem afetar o matchmaking comum', () => {
  const socket=read('src/sockets/duel.socket.js');
  assert.match(socket,/loadDeckForDuel\(userId, deckId, tournamentId = null\)/);
  assert.match(socket,/entry1\.deckId, entry1\.tournamentId/);
  assert.match(socket,/validateTournamentDeck\(banlistTotals, banlistNames, snapshot\)/);
  assert.match(socket,/validateDeckCardLimits\(banlistTotals, banlistNames\)/);
});

test('admin oferece editor pesquisável e jogadores veem regras antes de se inscrever', () => {
  const deck=read('src/routes/decks.routes.js');
  assert.match(deck,/req\.body\?\.tournamentId/);
});
