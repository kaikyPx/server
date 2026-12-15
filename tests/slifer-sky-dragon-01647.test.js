'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {SLIFER_THE_SKY_DRAGON,SHOP_SINGLE_ONLY_IDS,isShopSingleOnlyCard}=require('../src/game/shop-single-only-cards');
const {isApprovedGameCard,isClassicEligible,hasValidatedEffect}=require('../src/game/card-eligibility');
const {isAllowedSetCard}=require('../src/game/available-card-pool');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {getCardBanlistInfo}=require('../src/game/banlist');
const {ensureStandaloneShopCards}=require('../src/services/shop-single-only.service');
const original=()=>({id:SLIFER_THE_SKY_DRAGON.id,name:SLIFER_THE_SKY_DRAGON.name,type:SLIFER_THE_SKY_DRAGON.cardType,
  atk:-1,def:-1,level:10,race:'Divine-Beast',attribute:'DIVINE'});
const m=(id,atk=1500,opts={})=>({id,name:`Monstro ${id}`,type:'Normal Monster',atk,def:1000,level:4,ownerId:opts.ownerId??1,instanceId:`m-${id}`,position:'attack',faceDown:false,...opts});
function fixture(){
 const game=createGame({duelId:1647,user1:{id:1,username:'A'},user2:{id:2,username:'B'},
   deck1:Array.from({length:35},(_,i)=>m(i+100,1000,{ownerId:1})),
   deck2:Array.from({length:35},(_,i)=>m(i+200,1000,{ownerId:2}))});
 game.turn=2;game.activePlayerId=1;game.phase='MAIN1';
 game.players[1].hand=[];game.players[2].hand=[];return game;
}
const slifer=(ownerId=1,more={})=>({...original(),instanceId:'slifer-'+ownerId,ownerId,position:'attack',faceDown:false,summonMethod:'normal',...more});
function check(result){assert.equal(result?.ok,true,result?.reason||JSON.stringify(result));return result;}
function summon(game,id,index=0,position='attack'){return applyAction(game,id,{type:'SUMMON',handIndex:index,position,tributeSlots:[]});}

test('Slifer: passcode oficial, tipo, catálogo e aprovação controlada por ID e nome; não vai a boosters',()=>{
 const c={...original(),card_type:'Effect Monster',first_tcg_date:'2012-08-27'};
 assert.equal(SHOP_SINGLE_ONLY_IDS.includes(10000020),true);
 assert.equal(isShopSingleOnlyCard(c),true);
 assert.equal(isAllowedSetCard(c),true);
 assert.equal(isClassicEligible(c),true);
 assert.equal(hasValidatedEffect(c),true);
 assert.equal(isApprovedGameCard(c),true);
 assert.equal(getEffectDefinition(c).key,'slifer_the_sky_dragon');
 assert.equal(getCardBanlistInfo(c.id,c.name).maxCopies,3);
 for(const counterfeit of [{...c,id:10000021},{...c,name:'Fake Slifer'},{...c,card_type:'Normal Monster'}])
   assert.equal(isApprovedGameCard(counterfeit),false);
 const p=path.join(__dirname,'..');
 assert.doesNotMatch(fs.readFileSync(path.join(p,'src/game/shop-single-only-cards.js'),'utf8'),/INSERT INTO card_pack_cards/);
 // Whitelist do motor legado é somente referência histórica. A liberação atual depende da data TCG.
 const {planRelease,readIndex,playable}=require('../engine/ocgcore/catalog');
 assert.ok(playable(readIndex().get(c.id)));
 const candidate={...c,misc_info:[{tcg_date:c.first_tcg_date}]};
 assert.throws(()=>planRelease([candidate],2003),/Nenhuma carta elegível/);
 assert.equal(planRelease([candidate],Number(c.first_tcg_date.slice(0,4))).accepted[0].card.id,c.id);
});

test('Slifer: registro offline preserva os atributos de monstro e dados de apresentação',async()=>{
 const inserts=[];
 const pool={execute:async(sql,args)=>{inserts.push([sql,args]);return [[]];}};
 const warn=console.warn;console.warn=()=>{};
 try{await ensureStandaloneShopCards(pool,async()=>{throw Error('offline');});} finally{console.warn=warn;}
 assert.equal(inserts.length,6);
 const row=inserts.find(([,args])=>args[0]===10000020);assert.ok(row);
 assert.equal(row[1][2],'Effect Monster');assert.equal(row[1][7],'effect');
 assert.equal(row[1][8],-1);assert.equal(row[1][9],-1);assert.equal(row[1][10],10);
 assert.equal(row[1][11],'Divine-Beast');assert.equal(row[1][12],'DIVINE');
});

test('Slifer: exige exatamente 3 tributos e não pode ser colocado em defesa',()=>{
 const g=fixture(),p=g.players[1];p.hand=[slifer(1)];
 p.field.monsters[0]=m(1);p.field.monsters[1]=m(2);p.field.monsters[2]=m(3);
 assert.equal(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[0,1]}).ok,false);
 assert.equal(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'defense',tributeSlots:[0,1,2]}).ok,false);
 assert.equal(p.hand.length,1);assert.equal(p.graveyard.length,0);
 check(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[0,1,2]}));
 assert.ok(p.field.monsters[0] && p.field.monsters[0].id===10000020);
 assert.equal(p.graveyard.length,3);
});

test('Slifer: sua invocação normal não abre resposta para Horn of Heaven',()=>{
 const g=fixture(),p=g.players[1],opp=g.players[2];p.hand=[slifer(1)];
 for(let i=0;i<3;i++)p.field.monsters[i]=m(i+5);
 opp.field.monsters[0]=m(20,1300,{ownerId:2});
 opp.field.spells[0]={id:98069388,name:'Horn of Heaven',type:'Trap Card',instanceId:'horn',ownerId:2,faceDown:true,setTurn:1};
 const r=check(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[0,1,2]}));
 assert.equal(r.chainOpened,false);assert.equal(g.chain,null);
 assert.equal(p.field.monsters[0].id,10000020);
});

test('Slifer: ATK/DEF 1000 por carta na mão são dinâmicos, Skill Drain neutraliza',()=>{
 const g=fixture(),p=g.players[1];p.field.monsters[0]=slifer();p.hand=[m(11),m(12),m(13)];
 let s=viewFor(g,1).players[1].field.monsters[0];assert.equal(s.atk,3000);assert.equal(s.def,3000);
 p.hand.pop();s=viewFor(g,1).players[1].field.monsters[0];assert.equal(s.atk,2000);
 p.field.spells[0]={id:82732705,name:'Skill Drain',type:'Trap Card',faceDown:false,activated:true,instanceId:'drain'};
 s=viewFor(g,1).players[1].field.monsters[0];assert.equal(s.atk,0);assert.equal(s.def,0);
});

test('Slifer: invocação rival em Ataque perde 2000 ATK, persiste após Slifer sair; a 0 destrói',()=>{
 const g=fixture();g.players[1].field.monsters[0]=slifer();g.activePlayerId=2;
 let opp=g.players[2];opp.hand=[m(31,2700,{ownerId:2})];
 check(summon(g,2));
 let s=viewFor(g,2).players[2].field.monsters[0];assert.equal(s.atk,700);
 g.players[1].field.monsters[0]=null;assert.equal(viewFor(g,2).players[2].field.monsters[0].atk,700);
 g.players[1].field.monsters[0]=slifer();opp.normalSummoned=false;
 opp.hand=[m(32,1800,{ownerId:2})];check(summon(g,2));
 assert.equal(opp.field.monsters[1],null);assert.ok(opp.graveyard.some(x=>x.id===32));
});

test('Slifer: invocar em Defesa face-down não causa perda de ATK nem destruição',()=>{
 const g=fixture();g.players[1].field.monsters[0]=slifer();g.activePlayerId=2;
 g.players[2].hand=[m(35,600,{ownerId:2})];check(summon(g,2,0,'defense'));
 assert.equal(g.players[2].field.monsters[0].sliferAttackLoss||0,0);
 assert.equal(g.players[2].field.monsters[0].faceDown,true);
});

test('Slifer: Invocação-Especial vai ao Cemitério na Fase Final, Invocação-Normal permanece',()=>{
 const g=fixture(),p=g.players[1];
 p.field.monsters[0]=slifer(1,{summonMethod:'special',specialSummonedThisTurn:true});
 p.field.monsters[1]=slifer(1,{instanceId:'normal',summonMethod:'normal'});
 check(applyAction(g,1,{type:'SELECT_PHASE',phase:'END'}));
 assert.equal(p.field.monsters[0],null);assert.equal(p.field.monsters[1].instanceId,'normal');
 assert.ok(p.graveyard.some(x=>x.id===10000020));
});

test('Slifer: Monster Reborn o Invoca por Invocação-Especial e o envia ao Cemitério no fim do turno',()=>{
 const g=fixture(),p=g.players[1];
 p.graveyard=[slifer(1,{instanceId:'slifer-reborn'})];
 p.hand=[{id:83764718,name:'Monster Reborn',type:'Spell Card',instanceId:'monster-reborn',ownerId:1}];
 check(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,
   target:{ownerId:1,zone:'graveyard',index:0,instanceId:'slifer-reborn'}}));
 assert.equal(g.pendingChoice?.type,'special_summon_position');
 check(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:'attack'}));
 const revived=p.field.monsters.find(c=>c?.id===10000020);
 assert.ok(revived,'Slifer foi ressuscitado pelo efeito real de Monster Reborn');
 assert.equal(revived.summonMethod,'effect');
 assert.equal(viewFor(g,1).players[1].field.monsters.some(c=>c?.id===10000020),true);
 check(applyAction(g,1,{type:'SELECT_PHASE',phase:'END'}));
 assert.equal(p.field.monsters.some(c=>c?.id===10000020),false);
 assert.equal(p.graveyard.some(c=>c?.id===10000020),true);
});

test('Slifer: Skill Drain impede o efeito de -2000 ATK e impede a saída na Fase Final',()=>{
 const g=fixture(),p=g.players[1];
 p.field.monsters[0]=slifer(1,{summonMethod:'effect'});
 p.field.spells[0]={id:82732705,name:'Skill Drain',type:'Trap Card',instanceId:'skill-drain',faceDown:false,activated:true};
 g.activePlayerId=2;
 const opponent=g.players[2]; opponent.hand=[m(72,1800,{ownerId:2})];
 check(summon(g,2));
 assert.equal(viewFor(g,2).players[2].field.monsters[0].atk,1800);
 g.activePlayerId=1;
 check(applyAction(g,1,{type:'SELECT_PHASE',phase:'END'}));
 assert.equal(p.field.monsters[0]?.id,10000020);
});
