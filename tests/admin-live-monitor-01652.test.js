'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {liveSnapshot}=require('../src/services/admin-live-monitor.service');
const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
function socket(userId,username,id,connected=true){return{id,connected,data:{userId,username}}}
function build(){
 const sockets=new Map([
 ['s1',socket(5,'Ana','s1')],['s2',socket(5,'Ana','s2')],['s3',socket(7,'Bruno','s3')],
 ['s4',socket(8,'Carla','s4')],['s5',socket(9,'Davi','s5')],['s6',socket(10,'Eva','s6')],['bad',{connected:true,data:{username:'sem id'}}],
 ['off',socket(11,'Offline','off',false)]
 ]);
 const io={sockets:{sockets}};
 const games=new Map([[100,{duelId:100,status:'active',monitorStartedAt:Date.now()-25000,ranked:true,turn:3,phase:'BATTLE',activePlayerId:5,
   playerOrder:[5,7],players:{5:{username:'Ana',lifePoints:5500,socketId:'s1',hand:[{name:'CARTA PRIVADA'}]},7:{username:'Bruno',lifePoints:2600,socketId:'s3',deck:[{name:'BARALHO PRIVADO'}]}}}],
 [90,{duelId:90,status:'finished',playerOrder:[8,11],players:{}}]]);
 const queue=[{userId:8,username:'Carla'}];
 const pendingMatches=new Map([['j',{status:'choosing',players:[{userId:9},{userId:10}]}]]);
 const playerToDuel=new Map([[5,100],[7,100]]);
 return{io,sources:{games,queue,pendingMatches,playerToDuel}};
}
test('01652: conta sessões duplicadas apenas uma vez, ignora sessão desconectada e não autenticada',()=>{
 const {io,sources}=build();const result=liveSnapshot(io,sources);
 assert.equal(result.totals.online,5);
 assert.equal(result.totals.connections,6);
 assert.equal(result.players.find(p=>p.id===5).connections,2);
 assert.equal(result.players.some(p=>p.username==='Offline'),false);
});
test('01652: status fila, jokepô e duelo são calculados a partir do motor',()=>{
 const {io,sources}=build();const snap=liveSnapshot(io,sources);
 assert.deepEqual(snap.totals,{online:5,connections:6,activeDuels:1,inDuel:2,queue:1,janken:2});
 assert.equal(snap.players.find(p=>p.id===5).status,'dueling');
 assert.equal(snap.players.find(p=>p.id===8).status,'queue');
 assert.equal(snap.players.find(p=>p.id===9).status,'janken');
 assert.equal(snap.players.find(p=>p.id===5).duelId,100);
});
test('01652: reporta dados públicos de partidas e não expõe cartas nem sockets ou tokens',()=>{
 const {io,sources}=build();const result=liveSnapshot(io,sources),duel=result.duels[0];
 assert.equal(duel.id,100);assert.equal(duel.turn,3);assert.equal(duel.phase,'Fase de Batalha');
 assert.equal(duel.mode,'ranked');assert.equal(duel.players[0].lifePoints,5500);
 assert.equal(duel.players[0].connected,true);
 assert.ok(duel.startedAt);
 const json=JSON.stringify(result);
 for(const word of ['CARTA PRIVADA','BARALHO PRIVADO','socketId','hand','deck','token'])assert.equal(json.includes(word),false,word);
});
test('01652: perde conexão na partida sem retirar usuário de outras abas online',()=>{
 const {io,sources}=build();sources.games.get(100).players[5].socketId='s-inexistente';
 const snap=liveSnapshot(io,sources);
 assert.equal(snap.totals.online,5);assert.equal(snap.duels[0].players[0].connected,false);
 assert.equal(snap.players.find(p=>p.id===5).status,'dueling');
});
test('01652: duelos concluídos ou abandonados não aparecem ao vivo',()=>{
 const {io,sources}=build();sources.games.get(100).status='finished';
 const snap=liveSnapshot(io,sources);
 assert.equal(snap.duels.length,0);assert.equal(snap.totals.activeDuels,0);
 assert.equal(snap.players.find(p=>p.id===5).status,'online');
});
test('01652: funciona com zero sockets e zero duelos',()=>{
 const snap=liveSnapshot({sockets:{sockets:new Map()}},{});
 assert.equal(snap.totals.online,0);assert.equal(snap.totals.activeDuels,0);
 assert.deepEqual(snap.players,[]);assert.deepEqual(snap.duels,[]);
});
test('01652: limites de paginação impedem retorno gigantesco sem alterar totais',()=>{
 const sockets=new Map();for(let i=1;i<=275;i++)sockets.set('s'+i,socket(i,'User'+i,'s'+i));
 const result=liveSnapshot({sockets:{sockets}},{});
 assert.equal(result.totals.online,275);assert.equal(result.players.length,250);assert.equal(result.truncated.players,true);
});
test('01652: rota administrativa está depois de autenticação e ACL, sem exigir banco',()=>{
 const code=read('src/routes/admin.routes.js');
 const auth=code.indexOf('router.use(requireAuth)');
 const access=code.indexOf('router.use((req,res,next) => isRarityAdmin');
 const live=code.indexOf("router.get('/live'");
 const db=code.indexOf('await ensureAdminBanlist(); next();');
 assert.ok(auth>=0 && auth<access && access<live && live<db);
 assert.match(code,/res\.set\('Cache-Control','private, no-store'\)/);
 assert.match(code,/getLiveMonitoringSnapshot\(req\.app\.get\('io'\)\)/);
});
test('01652: socket indica início e reutiliza os mapas existentes',()=>{
 const code=read('src/sockets/duel.socket.js');
 assert.match(code,/game\.monitorStartedAt = Date\.now\(\);/);
 assert.match(code,/getLiveMonitoringSnapshot\(io\)/);
 assert.match(code,/games, queue, pendingMatches, playerToDuel/);
});
