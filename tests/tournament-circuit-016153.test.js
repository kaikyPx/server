'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
// O teste unitário não precisa de uma conexão MySQL real.
const Module=require('node:module');
const loadOriginal=Module._load;
Module._load=function(id,parent,isMain){
 if(id==='../config/database') return {pool:{}};
 if(id==='./tournament.service') return {broadcastTournamentUpdate:()=>{},applyTournamentMatchResult:async()=>{}};
 if(id==='./competitive-seasons-016141.service') return {activeSeason:async()=>null,listSeasons:async()=>[]};
 return loadOriginal.call(this,id,parent,isMain);
};
let hub;
try {hub=require('../src/services/tournament-hub-016153.service');}
finally {Module._load=loadOriginal;}

test('categorias do circuito são explícitas e não permitem valores arbitrários',()=>{
 assert.deepEqual(Object.keys(hub.CATEGORIES),['weekly','monthly','flash','special']);
 assert.equal(hub.validateCategory('flash'),'flash');
 assert.throws(()=>hub.validateCategory('other'),/Categoria/);
});
test('limites para edição de regulamento e premiações verificam entradas',()=>{
 assert.equal(hub.validateRules('  MD1  '),'MD1');
 assert.throws(()=>hub.validateRules('x'.repeat(6001)),/6.000/);
 const valid=[1,2,3].map(i=>({placement:i,coins:150,chips:10,diamonds:25,cardId:i,cosmeticKey:i===1?'frame_silver':''}));
 assert.equal(hub.validatePrizeChanges(valid)[0].cosmeticKey,'frame_silver');
 assert.throws(()=>hub.validatePrizeChanges(valid.slice(0,2)),/três/);
 assert.throws(()=>hub.validatePrizeChanges(valid.map((x,i)=>i===1?{...x,diamonds:10001}:x)),/Prêmios/);
 assert.throws(()=>hub.validatePrizeChanges(valid.map((x,i)=>i===0?{...x,cosmeticKey:'../../foo'}:x)),/Cosmético/);
});
test('edição após início falha antes de qualquer UPDATE',async()=>{
 const actions=[];const future=new Date(Date.now()+3600000);let rolledBack=false;
 const db={getConnection:async()=>({beginTransaction:async()=>{},execute:async(sql)=>{
  actions.push(sql);return [[{id:1,status:'live',starts_at:future}]];
 },rollback:async()=>{rolledBack=true;},release:()=>{}})};
 await assert.rejects(()=>hub.updateTournament(1,{},9,db),/Apenas torneios agendados/);
 assert.equal(rolledBack,true);assert.equal(actions.some(s=>s.startsWith('UPDATE ')),false);
});
test('cancelamento de evento ao vivo com duelo em andamento é recusado sem alterar partidas',async()=>{
 const queries=[];
 const db={getConnection:async()=>({beginTransaction:async()=>{},execute:async(sql)=>{
  queries.push(sql);if(sql.startsWith('SELECT id,status'))return [[{id:1,status:'live'}]];
  if(sql.includes('COUNT(*) AS total FROM tournament_matches'))return [[{total:1}]];
  return [[]];},rollback:async()=>{},release:()=>{}})};
 await assert.rejects(()=>hub.cancelTournament(1,'Cancelamento justificado',9,db),/duelos em andamento/);
 assert.ok(!queries.some(x=>x.startsWith('UPDATE ')));
});
test('resultado manual não aplica a partidas de outro torneio',async()=>{
 let rolled=false;
 const db={getConnection:async()=>({beginTransaction:async()=>{},execute:async()=>[[{tournament_id:2}]],rollback:async()=>{rolled=true},release:()=>{}})};
 await assert.rejects(()=>hub.adminMatchResult(1,3,6,true,'Ausência comprovada',9,db),/não pertence/);
 assert.equal(rolled,true);
});
test('migração 077 é aditiva e inclui prêmios e auditoria',()=>{
 const sql=read('database/migrations/077_tournament_circuit_016153.sql');
 assert.match(sql,/information_schema\.COLUMNS/);
 for(const field of ['category','rules_text','diamonds','cosmetic_key'])assert.ok(sql.includes(`'${field}'`));
 assert.match(sql,/CREATE TABLE IF NOT EXISTS tournament_admin_actions/);
 assert.doesNotMatch(sql,/DROP TABLE|DELETE FROM tournaments/i);
});
test('API usa ACL Pegasus, bloqueio de edição após o início e auditoria',()=>{
 const admin=read('src/routes/admin.routes.js'),service=read('src/services/tournament-hub-016153.service.js');
 for(const op of ["router.put('/tournaments/:id'","router.post('/tournaments/:id/cancel'","router.post('/tournaments/:id/matches/:matchId/result'","router.delete('/tournaments/:id/participants/:userId'"])
  assert.ok(admin.includes(op),op);
 assert.match(admin,/isAllowedAdminWriteOrigin/);
 assert.match(service,/FOR UPDATE/);
 assert.match(service,/action_type/);
 assert.match(service,/duelos em andamento/);
});
test('premiações continuam atômicas com recibo único, diamantes e cosméticos',()=>{
 const s=read('src/services/tournament.service.js');
 assert.match(s,/INSERT IGNORE INTO tournament_prize_receipts/);
 assert.match(s,/receipt\.affectedRows\) !== 1/);
 assert.match(s,/diamonds=diamonds\+\?/);
 assert.match(s,/INSERT IGNORE INTO game_cosmetic_inventory/);
 assert.match(s,/administrative &&/);
});
