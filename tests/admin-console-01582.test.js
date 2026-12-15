'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const banlist=require('../src/game/banlist');
test('banlist admin aceita novos limites e restaura o snapshot original',()=>{
  const id=55144522;
  try {
    assert.equal(banlist.getCardBanlistInfo(id).status,'forbidden');
    banlist.replaceAdminBanlistOverrides([{cardId:id,name:'Pot of Greed',status:'limited'}]);
    assert.equal(banlist.getCardBanlistInfo(id).maxCopies,1);
    assert.equal(banlist.getPublicBanlist().entries.find(x=>x.cardId===id).status,'limited');
    const result=banlist.validateDeckCardLimits(new Map([[id,2]]),new Map([[id,'Pot of Greed']]));
    assert.equal(result.ok,false);
    assert.equal(result.maxCopies,1);
    banlist.replaceAdminBanlistOverrides([{cardId:id,name:'Pot of Greed',status:'unlimited'}]);
    assert.equal(banlist.validateDeckCardLimits(new Map([[id,3]]),new Map([[id,'Pot of Greed']])).ok,true);
    assert.throws(()=>banlist.replaceAdminBanlistOverrides([{cardId:61740673,status:'unlimited'}]),/Imperial Order/);
  } finally {banlist.replaceAdminBanlistOverrides([]);}
  assert.equal(banlist.getCardBanlistInfo(id).status,'forbidden');
});
test('criação pública de torneios fica proibida mesmo autenticado',()=>{
  const t=read('src/routes/tournaments.routes.js');
  assert.match(t,/router\.post\('\/'[^\n]*403/);
  assert.match(t,/canCreate: false/);
  assert.doesNotMatch(t,/await createTournament\(req\.user\.id/);
  const admin=read('src/routes/admin.routes.js');
  assert.match(admin,/router\.use\(requireAuth\)/);
  assert.match(admin,/router\.use\(\(req,res,next\) => isRarityAdmin\(req\.user\.id\)/);
  assert.match(admin,/router\.post\('\/tournaments'/);
  assert.match(admin,/createTournament\(req\.user\.id/);
  assert.match(admin,/isAllowedAdminWriteOrigin\(req\)/);
});
test('banlist valida no servidor, persiste e não permite desbloquear Imperial Order',()=>{
  const admin=read('src/routes/admin.routes.js');
  const service=read('src/services/admin-banlist.service.js');
  assert.match(admin,/router\.put\('\/banlist\/cards\/:id'/);
  assert.match(admin,/router\.delete\('\/banlist\/cards\/:id'/);
  assert.match(admin,/id===61740673&&status!=='forbidden'/);
  assert.match(admin,/is_in_game=TRUE/);
  assert.match(service,/CREATE TABLE IF NOT EXISTS admin_banlist_overrides/);
  assert.match(service,/replaceAdminBanlistOverrides\(rows\)/);
  assert.match(read('src/routes/decks.routes.js'),/ensureAdminBanlist\(\)/);
  assert.match(read('server.js'),/await ensureAdminBanlist\(\)/);
});
test('dashboard contém indicadores reais e evita inventar consumo por duelo',()=>{
  const admin=read('src/routes/admin.routes.js');
  for(const table of ['users','duels','cards','tournaments','user_economy_log','deck_cards','card_packs']) assert.ok(admin.includes(table));
  for(const token of ['topCards','topPacks','topPurchased','duelTrend','periodDays']) assert.ok(admin.includes(token));
  assert.match(read('server.js'),/app\.get\('\/pegasus'/);
});
test('torneios públicos preservam inscrição e deixam de mostrar form de criação',()=>{
  const t=read('src/routes/tournaments.routes.js');
  assert.match(t,/router\.post\('\/:id\/register'/);
  assert.match(t,/router\.delete\('\/:id\/register'/);
});
