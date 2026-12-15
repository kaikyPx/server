'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const {PRIZE_BRACKETS,THEMES,resetForRating,defaultPrizes,validateSeasonInput,bracketForPosition}=require('../src/game/season-rules-016141');
test('0.16.141: 11 faixas são exatas, sem sobreposição até 200',()=>{
 assert.deepEqual(PRIZE_BRACKETS.map(x=>x.code),['1','2','3','4','5','6-10','11-20','21-50','51-100','101-150','151-200']);
 for(let place=1;place<=200;place++)assert.equal(PRIZE_BRACKETS.filter(x=>place>=x.from&&place<=x.to).length,1,`posição ${place}`);
 assert.equal(bracketForPosition(0),null);assert.equal(bracketForPosition(201),null);
 assert.equal(Object.keys(THEMES).length,6);
});
test('0.16.141: reset para zero em todas as patentes',()=>{
 const ratings=[-500,0,1000,1149,1150,1350,1549,1550,1799,1800,2199,2200,9999];
 assert.deepEqual(ratings.map(resetForRating),ratings.map(()=>0));
});
test('0.16.141: configurações exigem todas as faixas, valores corretos e imagens locais',()=>{
 const valid={title:'Eclipse dos Dragões',theme:'dragons',description:'Temporada de fogo',prizes:defaultPrizes('dragons')};
 assert.equal(validateSeasonInput(valid).prizes.length,11);
 assert.throws(()=>validateSeasonInput({...valid,prizes:valid.prizes.slice(0,10)}),/11 faixas/);
 assert.throws(()=>validateSeasonInput({...valid,prizes:valid.prizes.map((p,i)=>i===1?{...p,code:'1'}:p)}),/repetida/);
 assert.throws(()=>validateSeasonInput({...valid,prizes:valid.prizes.map((p,i)=>i===0?{...p,diamonds:-1}:p)}),/inválidos/);
 assert.throws(()=>validateSeasonInput({...valid,prizes:valid.prizes.map((p,i)=>i===0?{...p,trophyImageUrl:'https://attacker.com/p.png'}:p)}),/Imagem de troféu inválida/);
});
const stubPool={execute:async()=>[[]],getConnection:async()=>{throw Error('not called');}};
const originalLoad=Module._load;
Module._load=function(id,parent,isMain){
 if(parent?.filename?.replace(/\\/g,'/').endsWith('/src/services/competitive-seasons-016141.service.js')&&id==='../config/database')return {pool:stubPool};
 return originalLoad.call(this,id,parent,isMain);
};
let service;try{service=require('../src/services/competitive-seasons-016141.service');}finally{Module._load=originalLoad;}
function fakeDb({active=true,live=0,liveBots=0,standings=2,failAt='',finished=false}={}){
 const calls=[],state={commits:0,rollbacks:0};
 const start=new Date('2026-11-01T00:00:00Z'),end=new Date('2026-12-01T00:00:00Z');
 const prizes=defaultPrizes();
 const cn={beginTransaction:async()=>calls.push('BEGIN'),commit:async()=>{state.commits++;calls.push('COMMIT');},rollback:async()=>{state.rollbacks++;calls.push('ROLLBACK');},release:()=>{},
  execute:async(sql,params)=>{
   calls.push({sql,params});if(failAt&&sql.includes(failAt))throw Error('simulated database failure');
   if(sql.includes('FROM competitive_season_control')&&sql.includes('FOR UPDATE'))return [[{active_season_id:active?10:null}]];
   if(sql.includes('FROM competitive_seasons')&&sql.includes('FOR UPDATE'))return [[{id:10,status:finished?'finished':'active',starts_at:start,ends_at:end}]];
   if(sql.includes('UTC_TIMESTAMP() AS currentTime'))return [[{currentTime:new Date('2026-12-02T00:00:00Z')}]];
   if(sql.includes("FROM duels WHERE ranked=1 AND status='active'"))return [[{amount:live}]];
   if(sql.includes("FROM ranked_bot_matches WHERE season_id=? AND status='active'"))return [[{amount:liveBots}]];
   if(sql.includes('FROM competitive_season_prizes'))return [prizes.map(p=>({code:p.code,from:p.from,to:p.to,gold:p.gold,diamonds:p.diamonds,trophyTitle:p.trophyTitle,trophyImageUrl:p.trophyImageUrl}))];
   if(sql.includes('FROM (')&&sql.includes('JOIN users u ON u.id=r.player_id'))return [[...Array(standings)].map((_,i)=>({id:i+1,username:'Duelista'+i,rating:2200-i*100,seasonPoints:120-i*20,games:2,wins:1,losses:1}))];
   return [{affectedRows:1}];
  }};
 return {db:{getConnection:async()=>cn},calls,state};
}
test('0.16.141: encerramento atômico registra standings, prêmios, log e reset, com uma confirmação',async()=>{
 const {db,calls,state}=fakeDb();const result=await service.finishSeason(10,{db,actorId:1});
 assert.equal(result.classified,2);assert.equal(result.awarded,2);assert.equal(state.commits,1);assert.equal(state.rollbacks,0);
 for(const part of ['INSERT INTO competitive_season_standings','INSERT INTO competitive_season_awards','SET u.coins=u.coins+a.gold,u.diamonds=u.diamonds+a.diamonds','INSERT INTO user_economy_log','INSERT INTO competitive_season_rating_resets','SET u.rating=r.after_rating',"status='finished'","active_season_id=NULL"])
  assert.ok(calls.some(c=>c.sql?.includes(part)),part);
 assert.ok(calls.findIndex(c=>c.sql?.includes('INSERT INTO competitive_season_rating_resets'))<calls.findIndex(c=>c.sql?.includes('SET u.rating=r.after_rating')));
});
test('0.16.141: partidas ativas bloqueiam pagamentos e rating reset',async()=>{
 const {db,calls,state}=fakeDb({live:1});await assert.rejects(service.finishSeason(10,{db}),/duelos ranqueados ativos/);
 assert.equal(state.rollbacks,1);assert.equal(state.commits,0);
 assert.equal(calls.some(c=>c.sql?.includes('UPDATE users')),false);
});
test('0.16.141: falha no crédito aciona rollback de troféus e reset',async()=>{
 const {db,state}=fakeDb({failAt:'SET u.coins=u.coins+a.gold'});
 await assert.rejects(service.finishSeason(10,{db}),/simulated database failure/);
 assert.equal(state.commits,0);assert.equal(state.rollbacks,1);
});
test('0.16.141: encerrar duas vezes não pode pagar prêmio outra vez',async()=>{
 const {db,calls,state}=fakeDb({finished:true});const result=await service.finishSeason(10,{db});
 assert.equal(result.alreadyFinished,true);assert.equal(state.commits,1);
 assert.ok(!calls.some(c=>c.sql?.includes('UPDATE users')));
});
test('0.16.141: criação de ranqueado é sincronizada com a mesma trava transacional',()=>{
 const socket=read('src/sockets/duel.socket.js');
 assert.match(socket,/lockActiveSeasonForDuel\(creation\)/);
 assert.match(socket,/checkRankedAvailability/);
 assert.match(socket,/SELECT active_season_id FROM competitive_season_control WHERE id=1 FOR UPDATE/);
 const serviceSource=read('src/services/competitive-seasons-016141.service.js');
 assert.match(serviceSource,/INTERVAL 30 DAY/);
 assert.match(serviceSource,/PRIMARY KEY\(season_id,user_id\)|competitive_season_awards/);
});
test('0.16.141: painel possui as 11 faixas, interface pública e 6 artes de troféu',()=>{
 for(const name of Object.keys(THEMES))assert.ok(fs.existsSync(path.join(root,`frontend/public/assets/trophies/season-${name}.svg`)),name);
 assert.ok(fs.existsSync(path.join(root,'database/migrations/072_competitive_seasons_016141.sql')));
});

test('0.16.141: pontuação da temporada vem de ganhos ranqueados, sem confundir com rating global',()=>{
 const source=read('src/services/competitive-seasons-016141.service.js');
 assert.match(source,/GREATEST\(0,u\.rating\) AS seasonPoints/);
 assert.match(source,/rating_change_p1/);assert.match(source,/rating_change_p2/);
 assert.match(source,/ORDER BY seasonPoints DESC/);
 assert.match(source,/s\.season_points AS seasonPoints/);
 assert.match(source,/coin_delta,diamond_delta,tournament_chip_delta/);
 const migration=read('database/migrations/072_competitive_seasons_016141.sql');
 assert.match(migration,/season_points INT NOT NULL/);
 assert.ok(!/^USE /im.test(migration),'não deve fixar banco de dados fora do DB_NAME');
});

test('0.16.141: início/fim das temporadas e duelos persistem no mesmo horário UTC',()=>{
 const serviceSource=read('src/services/competitive-seasons-016141.service.js');
 assert.match(serviceSource,/DATE_FORMAT\(starts_at/);
 assert.match(serviceSource,/DATE_FORMAT\(ends_at/);
 const duel=read('src/sockets/duel.socket.js');
 assert.match(duel,/started_at\) VALUES[^\n]*UTC_TIMESTAMP\(\)/);
 assert.match(serviceSource,/UTC_TIMESTAMP\(\)/);
});

test("ranked bots block season closing until settled",async()=>{const {db,state}=fakeDb({liveBots:1});await assert.rejects(service.finishSeason(10,{db}),/duelos ranqueados ativos/);assert.equal(state.rollbacks,1);});
