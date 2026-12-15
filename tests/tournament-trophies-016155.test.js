'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
const urls=require('../src/services/tournament-trophy-url-016155');
const {validatePoster}=require('../src/services/site-poster-upload.service');
function withDb(fake){
 const module={exports:{}};
 const filename=path.join(root,'src/services/tournament-trophies-016155.service.js');
 const realRequire=require('node:module').createRequire(filename);
 const mocked=spec=>spec==='../config/database'?{pool:fake}:spec==='./tournament.service'?{broadcastTournamentUpdate(id){fake.broadcasts.push(id)}}:realRequire(spec);
 vm.runInThisContext(`(function(require,module,exports,__dirname){${read('src/services/tournament-trophies-016155.service.js')}\n})`,{filename})(mocked,module,module.exports,path.dirname(filename));
 return module.exports;
}
function fakeDatabase({missing=false,incomplete=false}={}){
 const database={calls:[], broadcasts:[],committed:0,rolledBack:0,released:0};
 database.getConnection=async()=>({
  beginTransaction:async()=>database.calls.push(['begin']),
  execute:async(sql,args)=>{
   database.calls.push([sql,args]);
   if(sql.startsWith('SELECT id FROM tournaments'))return [missing?[]:[{id:14}]];
   if(sql.startsWith('SELECT placement FROM tournament_prizes'))return [incomplete?[{placement:1}]:[{placement:1},{placement:2},{placement:3}]];
   return [{affectedRows:1}];
  },
  commit:async()=>{database.committed++}, rollback:async()=>{database.rolledBack++},release:()=>{database.released++}
 });
 return database;
}
const files=(suffix=null)=>[1,2,3].map((placement)=>({placement,imageUrl:suffix?`/uploads/tournament-trophies/${(String(placement).repeat(32))}.${suffix}`:null}));
test('0.16.155: três URLs customizadas aceitas; paths externos, scripts e traversal bloqueados',()=>{
 for(const f of ['png','jpg','webp'])assert.equal(urls.validTrophyUrl(`/uploads/tournament-trophies/${'a'.repeat(32)}.${f}`),true);
 for(const invalid of ['/uploads/tournament-trophies/a.svg','https://evil.test/a.png','/uploads/site-posters/'+'a'.repeat(32)+'.png','/uploads/tournament-trophies/../bad.png','/uploads/tournament-trophies/'+'a'.repeat(32)+'.png?x=1'])assert.equal(urls.validTrophyUrl(invalid),false,invalid);
 assert.equal(urls.displayedTrophy(1,null),'/assets/trophies/trophy-gold.png');
 assert.equal(urls.displayedTrophy(2,undefined),'/assets/trophies/trophy-silver.png');
 assert.equal(urls.displayedTrophy(3,'javascript:alert(1)'),'/assets/trophies/trophy-bronze.png');
 assert.equal(urls.displayedTrophy(1,files('png')[0].imageUrl),files('png')[0].imageUrl);
});
test('0.16.155: somente atualiza pódio completo, transação e auditoria, sem tocar nos prêmios',async()=>{
 const db=fakeDatabase();const service=withDb(db);
 const result=await service.updateTrophies(14,files('webp'),7);
 assert.equal(result.ok,true);assert.equal(db.committed,1);assert.equal(db.rolledBack,0);assert.equal(db.released,1);
 assert.deepEqual(db.broadcasts,[14]);
 const updates=db.calls.filter(([sql])=>sql.startsWith('UPDATE tournament_prizes'));
 assert.equal(updates.length,3);
 assert.ok(updates.every(([sql])=>/SET trophy_image_url=/.test(sql)&&!/SET coins=|SET chips=|SET diamonds=/.test(sql)));
 const audit=db.calls.find(([sql])=>sql.includes('INSERT INTO tournament_admin_actions'));
 assert.equal(audit[1][2],'trophy_images');
 assert.equal(JSON.parse(audit[1][3]).images.length,3);
});
test('0.16.155: restauração de padrões e transação para evento concluído preservam recibos',async()=>{
 const db=fakeDatabase();const service=withDb(db);
 const result=await service.updateTrophies(14,files(),2);
 assert.deepEqual(result.images.map(x=>x.trophyImage),['/assets/trophies/trophy-gold.png','/assets/trophies/trophy-silver.png','/assets/trophies/trophy-bronze.png']);
 assert.equal(db.committed,1);
 assert.equal(db.calls.some(([sql])=>/tournament_prize_receipts/.test(sql)),false);
});
test('0.16.155: rejeita URL inválida e lista incompleta antes de gravar',async()=>{
 const db=fakeDatabase();const service=withDb(db);
 await assert.rejects(()=>service.updateTrophies(14,[{placement:1,imageUrl:'/assets/trophies/trophy-gold.png'},...files().slice(1)],2),/URLs/);
 await assert.rejects(()=>service.updateTrophies(14,[{placement:1,imageUrl:null},{placement:3,imageUrl:null},{placement:2,imageUrl:null}],2),/três colocações/);
 assert.equal(db.calls.length,0);
});
test('0.16.155: evento inexistente ou sem pódio completo não recebe alterações',async()=>{
 for(const setup of [{missing:true},{incomplete:true}]){
  const db=fakeDatabase(setup),svc=withDb(db);
  await assert.rejects(()=>svc.updateTrophies(11,files(),1),/não encontrado|não foram encontradas/);
  assert.equal(db.committed,0);assert.equal(db.rolledBack,1);
 }
});
test('0.16.155: upload confere assinatura real da imagem, extensões e limite',async()=>{
 const fake=fakeDatabase();const svc=withDb(fake);
 await assert.rejects(()=>svc.storeTournamentTrophy(Buffer.from('fake png'),'image/png'),/assinatura|extensão|PNG/);
 const png=Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000','hex');
 assert.equal(validatePoster(png,'image/png'),'png');
 const url=await svc.storeTournamentTrophy(png,'image/png');
 assert.match(url,/^\/uploads\/tournament-trophies\/[a-f0-9]{32}\.png$/);
 const pathToFile=path.join(root,'public',url.slice(1));
 assert.deepEqual(fs.readFileSync(pathToFile),png);
 fs.unlinkSync(pathToFile);
});
test('0.16.155: a interface, o perfil e o clã utilizam a arte do prêmio',()=>{
 assert.match(read('src/routes/admin.routes.js'),/router\.post\('\/tournaments\/trophy-upload'/);
 assert.match(read('src/routes/admin.routes.js'),/router\.put\('\/tournaments\/:id\/trophies'/);
 assert.match(read('database/migrations/078_tournament_trophy_images_016155.sql'),/information_schema.COLUMNS/);
});
function realTournamentWithDb(fakePool){
 const module={exports:{}}; const file=path.join(root,'src/services/tournament.service.js');
 const createRequire=require('node:module').createRequire(file);
 const mocked=spec=>{
  if(spec==='../config/database')return {pool:fakePool};
  if(spec==='../game/tournament-bracket')return {createInitialRound:()=>({}),DEFAULT_TOURNAMENT_PRIZES:[{placement:1,coins:1000,chips:25},{placement:2,coins:600,chips:15},{placement:3,coins:300,chips:10}],shouldResolveNoShow:()=>false};
  if(spec==='../game/banlist')return {validateDeckCardLimits:()=>({ok:true})};
  if(spec==='../game/tournament-banlist')return {createTournamentBanlist:()=>({}),validateTournamentDeck:()=>({ok:true}),publicTournamentBanlist:()=>({})};
  if(spec==='./tournament-banlist.service')return {ensureTournamentBanlist:async()=>{},loadTournamentBanlist:async()=>null};
  return createRequire(spec);
 };
 vm.runInThisContext(`(function(require,module,exports){${read('src/services/tournament.service.js')}\n})`,{filename:file})(mocked,module,module.exports);
 return module.exports;
}
test('0.16.155: criar torneio grava a arte própria de cada uma das três posições',async()=>{
 const calls=[],conn={
  beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{throw Error('rollback inesperado');},release:()=>{},
  execute:async(sql,values)=>{
   calls.push([sql,values]);
   if(sql.includes('SELECT id FROM users WHERE'))return [[{id:1}]];
   if(sql.includes('COUNT(*) AS amount FROM tournaments'))return [[{amount:0}]];
   if(sql.includes('SELECT id FROM cards WHERE'))return [[{id:1},{id:2},{id:3}]];
   if(sql.includes('SELECT id,name,is_in_game FROM cards'))return [[{id:1,name:'Carta 1',is_in_game:1},{id:2,name:'Carta 2',is_in_game:1},{id:3,name:'Carta 3',is_in_game:1}]];
   if(sql.includes('INSERT INTO tournaments'))return [{insertId:28}];
   return [{affectedRows:1}];
  }
 };
 const service=realTournamentWithDb({getConnection:async()=>conn});
 const prize=files('webp');
 const result=await service.createTournament(1,{
  title:'Torneio Relâmpago',category:'flash',startsAt:new Date(Date.now()+3600000).toISOString(),maxPlayers:16,
  firstPlaceCardId:1,secondPlaceCardId:2,thirdPlaceCardId:3,
  prizes:prize.map((v,i)=>({placement:v.placement,coins:1000,chips:25,diamonds:10,cosmeticKey:null,trophyImageUrl:v.imageUrl}))
 });
 assert.equal(result.id,28);
 const inserts=calls.filter(([sql])=>sql.includes('INSERT INTO tournament_prizes'));
 assert.equal(inserts.length,3);
 assert.deepEqual(inserts.map(([,params])=>params[6]),prize.map(v=>v.imageUrl));
});
test('0.16.155: criação não aceita URL externa de troféu',async()=>{
 const service=realTournamentWithDb({getConnection:async()=>{throw Error('Não deve chegar ao banco');}});
 await assert.rejects(()=>service.createTournament(1,{
  title:'Torneio Inseguro',category:'special',startsAt:new Date(Date.now()+3600000).toISOString(),maxPlayers:16,
  firstPlaceCardId:1,secondPlaceCardId:2,thirdPlaceCardId:3,
  prizes:[{placement:1,coins:10,chips:10,trophyImageUrl:'https://evil.example/trophy.svg'},
    {placement:2,coins:10,chips:10},{placement:3,coins:10,chips:10}]
 }),/Arte de troféu inválida/);
});
