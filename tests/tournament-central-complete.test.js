'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const root=path.join(__dirname,'..');
function load(relative,pool){
 const file=path.join(root,relative),m={exports:{}},req=createRequire(file);
 const fake=id=>id==='../config/database'?{pool}:id==='./tournament-banlist.service'?{ensureTournamentBanlist:async()=>{}}:id==='./tournament.service'?{broadcastTournamentUpdate:()=>{}}:id==='./competitive-seasons-016141.service'?{activeSeason:async()=>null,listSeasons:async()=>[]}:req(id);
 vm.runInThisContext(`(function(require,module,exports){${fs.readFileSync(file,'utf8')}\n})`,{filename:file})(fake,m,m.exports);
 return m.exports;
}
test('central pede lista completa sem ampliar a consulta padrão usada pela home',async()=>{
 const log=[];const rows=Array.from({length:81},(_,i)=>({id:i+1,title:`Copa ${i+1}`,status:'completed'}));
 const db={execute:async(sql,params)=>{log.push([sql,params]);return [sql.includes('LIMIT 50')?rows.slice(0,50):rows]}};
 const svc=load('src/services/tournament.service.js',db);
 assert.equal((await svc.listTournaments(9)).length,50);
 const complete=await svc.listTournaments(9,{complete:true});assert.equal(complete.length,81);assert.equal(complete.at(-1).id,81);
 assert.match(log[0][0],/LIMIT 50/);assert.doesNotMatch(log[1][0],/LIMIT 50/);assert.match(log[1][0],/WHERE t.status IN \('scheduled','live','completed'\)/);
 assert.deepEqual(log.map(x=>x[1]),[[9,9],[9,9]]);
});
test('hall consulta todos os campeões registrados, mantendo a ordenação e sem limitar a 20',async()=>{
 const queries=[];const db={execute:async(sql)=>{queries.push(sql);if(sql.includes('AS trophyImage'))return [Array.from({length:32},(_,i)=>({userId:i+1,username:`Campeão ${i+1}`,titles:32-i,lastWin:'2026-12-01',frameKey:i===0?'frame_founder_mtd':null}))];return [[]]}};
 const svc=load('src/services/tournament-hub-016153.service.js',db);const h=await svc.getTournamentHub(9,db);
 assert.equal(h.champions.length,32);assert.equal(h.champions[0].frameKey,'frame_founder_mtd');assert.equal(h.champions[1].frameKey,null);assert.match(queries[0],/LEFT JOIN game_cosmetic_equipment ce ON ce.user_id=u.id/);assert.match(queries[0],/GROUP BY u.id,u.username,u.avatar_url,ce.frame_key/);assert.equal(h.champions.at(-1).username,'Campeão 32');
 assert.match(queries[0],/ORDER BY titles DESC,lastWin DESC,u.id ASC/);assert.doesNotMatch(queries[0],/LIMIT 20/);
});
test('rota completa é autenticada, solicitada explicitamente pelo frontend e não altera home',()=>{
 const route=fs.readFileSync(path.join(root,'src/routes/tournaments.routes.js'),'utf8'),frontend=fs.readFileSync(path.join(root,'frontend/src/features/tournaments/services/tournaments.service.ts'),'utf8'),home=fs.readFileSync(path.join(root,'src/routes/home.routes.js'),'utf8');
 assert.match(route,/router.use\(requireAuth\)/);assert.match(route,/complete: req.query.complete === '1'/);assert.match(frontend,/api\/tournaments\?complete=1/);assert.match(home,/listTournaments\(req.user.id\)/);
});
