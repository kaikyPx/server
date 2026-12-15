'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const root=path.join(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const prev=Module._load;Module._load=function(id,parent,isMain){if(parent?.filename.endsWith('/competitive-seasons-016141.service.js')&&id==='../config/database')return {pool:{}};return prev.call(this,id,parent,isMain);};
let service;try{service=require('../src/services/competitive-seasons-016141.service');}finally{Module._load=prev;}
const season={id:8,status:'active',start_iso:'2026-11-01T00:00:00Z',end_iso:'2026-12-01T00:00:00Z'};
test('profile AAA: posição real fora do top 100, ranking antes de filtrar e bots incluídos',async()=>{
 const calls=[];const db={execute:async(sql,args)=>{calls.push({sql,args});if(calls.length===1)return [[season]];return [[{id:52,placement:321,username:'D',rating:990,seasonPoints:1010,games:4,wins:3,losses:1}]];}};
 const result=await service.playerSeasonStanding(52,8,db);
 assert.deepEqual(result,{seasonId:8,standing:{rank:321,seasonPoints:1010,games:4,wins:3,losses:1,winRate:75}});
 assert.match(calls[1].sql,/ROW_NUMBER\(\) OVER \(ORDER BY seasonPoints DESC,wins DESC,games DESC,id ASC\)/);
 assert.match(calls[1].sql,/FROM ranked_bot_matches/);
 assert.match(calls[1].sql,/ranked WHERE id=\?$/);
 assert.equal(calls[1].args.at(-1),52);assert.equal(calls[1].args.length,8);
});
test('profile AAA: temporada encerrada consulta fotografia oficial e não reprocessa duelos',async()=>{
 const calls=[];const db={execute:async(sql,args)=>{calls.push({sql,args});return calls.length===1?[[{...season,status:'finished'}]]:[[{placement:2,seasonPoints:1580,games:20,wins:17,losses:3}]];}};
 const result=await service.playerSeasonStanding(52,8,db);assert.equal(result.standing.rank,2);assert.equal(result.standing.winRate,85);
 assert.match(calls[1].sql,/competitive_season_standings WHERE season_id=\? AND user_id=\?/);assert.deepEqual(calls[1].args,[8,52]);
});
test('profile AAA: sem participação não inventa classificação; temporada inválida dá 404',async()=>{
 let count=0;const db={execute:async()=>++count===1?[[season]]:[[]]};assert.deepEqual(await service.playerSeasonStanding(52,8,db),{seasonId:8,standing:null});
 await assert.rejects(service.playerSeasonStanding(52,99,{execute:async()=>[[]]}),e=>e.status===404);
});
test('profile AAA: quatro abas acessíveis, edição privada e histórico próprio protegido',()=>{
 const src=read('frontend/src/features/profile/pages/ProfilePage.tsx');const css=read('frontend/src/features/profile/pages/profile-aaa.css');
 for(const tab of ['overview','history','season','achievements']){assert.match(src,new RegExp(`id: '${tab}'`));assert.match(src,new RegExp(`id="profile-panel-${tab}"`));assert.match(src,new RegExp(`hidden=\\{activeTab !== '${tab}'\\}`));}
 assert.match(src,/role="tablist"/);assert.match(src,/aria-selected=\{activeTab === tab\}/);assert.match(src,/ArrowRight/);assert.match(src,/isOwnProfile && ownHistoryQuery.data/);assert.match(src,/enabled: isOwnProfile && activeTab === 'history'/);
 assert.match(src,/ref=\{editDialogRef\}/);assert.match(src,/ref=\{showcaseDialogRef\}/);assert.match(css,/\.md-aaa-tab-panel\[hidden\]/);assert.match(css,/@media \(max-width:760px\)/);
 const route=read('src/routes/competitive.routes.js');assert.match(route,/router\.use\(requireAuth\)/);assert.match(route,/router\.get\('\/players\/:id\/seasons\/:seasonId'/);
});
