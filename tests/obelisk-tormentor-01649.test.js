'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {OBELISK_THE_TORMENTOR,SHOP_SINGLE_ONLY_IDS,isShopSingleOnlyCard,SHOP_SINGLE_ONLY_CARDS}=require('../src/game/shop-single-only-cards');
const {isApprovedGameCard,isClassicEligible,hasValidatedEffect}=require('../src/game/card-eligibility');
const {isAllowedSetCard}=require('../src/game/available-card-pool');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {ensureStandaloneShopCards}=require('../src/services/shop-single-only.service');
const root=path.resolve(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
const card=(ownerId=1,extra={})=>({id:10000000,name:'Obelisk the Tormentor',type:'Effect Monster',atk:4000,def:4000,level:10,race:'Divine-Beast',attribute:'DIVINE',instanceId:`obelisk-${ownerId}`,ownerId,position:'attack',faceDown:false,summonMethod:'normal',...extra});
const m=(id,ownerId=1,atk=1800,extra={})=>({id,name:`Monstro ${id}`,type:'Normal Monster',atk,def:1200,level:4,instanceId:`monster-${id}`,ownerId,position:'attack',faceDown:false,...extra});
const fixture=()=>{
 const game=createGame({duelId:1649,user1:{id:1,username:'A'},user2:{id:2,username:'B'},deck1:Array.from({length:40},(_,i)=>m(1100+i)),deck2:Array.from({length:40},(_,i)=>m(2200+i,2))});
 game.turn=2;game.activePlayerId=1;game.phase='MAIN1';game.players[1].hand=[];game.players[2].hand=[];
 return game;
};
const check=result=>{assert.equal(result?.ok,true,result?.reason||JSON.stringify(result));return result;};
const activate=(g,slot=0)=>applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot});
const pay=(g,slots)=>{
 const result=check(activate(g));assert.equal(result.choicePending,true);
 const pending=g.pendingChoice;assert.equal(pending.type,'effect_multi_choice');assert.equal(pending.filterKey,'obelisk_tribute_cost');
 const ids=slots.map(slot=>pending.candidates.find(x=>x.ref?.slot===slot)?.choiceId);
 assert.ok(ids.every(Boolean));
 return check(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceIds:ids}));
};

test('Obelisk: ID, dados oficiais, whitelist, loja avulsa e nenhuma inclusão em booster',()=>{
 const c={id:10000000,name:'Obelisk the Tormentor',type:'Effect Monster',card_type:'Effect Monster',first_tcg_date:'2010-01-01'};
 assert.equal(OBELISK_THE_TORMENTOR.atk,4000);assert.equal(OBELISK_THE_TORMENTOR.def,4000);
 assert.equal(OBELISK_THE_TORMENTOR.level,10);assert.equal(OBELISK_THE_TORMENTOR.attribute,'DIVINE');
 assert.ok(SHOP_SINGLE_ONLY_IDS.includes(c.id));assert.equal(SHOP_SINGLE_ONLY_CARDS.length,6);
 assert.equal(isShopSingleOnlyCard(c),true);assert.equal(isAllowedSetCard(c),true);
 assert.equal(isClassicEligible(c),true);assert.equal(hasValidatedEffect(c),true);assert.equal(isApprovedGameCard(c),true);
 assert.equal(getEffectDefinition(c)?.key,'obelisk_the_tormentor');
 for(const fake of [{...c,id:10000001},{...c,name:'Outro Deus'},{...c,card_type:'Normal Monster',type:'Normal Monster'}]) assert.equal(isApprovedGameCard(fake),false);
 assert.doesNotMatch(read('src/game/shop-single-only-cards.js'),/INSERT INTO card_pack_cards/);
 // Whitelist do motor legado é somente referência histórica. A liberação atual depende da data TCG.
 const {planRelease,readIndex,playable}=require('../engine/ocgcore/catalog');
 assert.ok(playable(readIndex().get(c.id)));
 const candidate={...c,misc_info:[{tcg_date:c.first_tcg_date}]};
 assert.throws(()=>planRelease([candidate],2003),/Nenhuma carta elegível/);
 assert.equal(planRelease([candidate],Number(c.first_tcg_date.slice(0,4))).accepted[0].card.id,c.id);
});

test('Obelisk: seed offline mantém imagem, DEF, ATK, raridade e ID para loja',async()=>{
 const inserts=[];const pool={execute:async(sql,args)=>{inserts.push([sql,args]);return [[]];}};
 const saved=console.warn;console.warn=()=>{};
 try{await ensureStandaloneShopCards(pool,async()=>{throw new Error('offline');});}finally{console.warn=saved;}
 assert.equal(inserts.length,6);
 const row=inserts.find(([,args])=>args[0]===10000000);assert.ok(row);
 assert.deepEqual(row[1].slice(7,13),['effect',4000,4000,10,'Divine-Beast','DIVINE']);
 assert.match(row[1][5],/10000000\.jpg/);
});

test('Obelisk: exige três Tributos e não aceita Baixar em Defesa',()=>{
 const g=fixture();const p=g.players[1];p.hand=[card()];for(let i=0;i<3;i++)p.field.monsters[i]=m(10+i);
 assert.equal(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[0,1]}).ok,false);
 assert.equal(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'defense',tributeSlots:[0,1,2]}).ok,false);
 assert.equal(p.hand.length,1);assert.equal(p.graveyard.length,0);
 check(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[0,1,2]}));
 assert.equal(p.field.monsters[0].id,10000000);assert.equal(p.graveyard.length,3);
});

test('Obelisk: Normal Summon não abre janela para Horn of Heaven',()=>{
 const g=fixture(),p=g.players[1],r=g.players[2];p.hand=[card()];for(let i=0;i<3;i++)p.field.monsters[i]=m(20+i);
 r.field.monsters[0]=m(35,2);r.field.spells[0]={id:98069388,name:'Horn of Heaven',type:'Trap Card',instanceId:'horn-obelisk',ownerId:2,faceDown:true,setTurn:1};
 const res=check(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[0,1,2]}));
 assert.equal(res.chainOpened,false);assert.equal(g.chain,null);assert.equal(p.field.monsters[0].id,10000000);
});

test('Obelisk: escolha dois monstros como custo sem destruir oponente antes da escolha',()=>{
 const g=fixture(),p=g.players[1],r=g.players[2];p.field.monsters[0]=card();p.field.monsters[1]=m(70);p.field.monsters[2]=m(71);r.field.monsters[0]=m(72,2);
 const start=check(activate(g));assert.equal(start.choicePending,true);assert.equal(p.graveyard.length,0);assert.equal(r.field.monsters[0].id,72);
 const pending=g.pendingChoice;assert.equal(pending.minSelect,2);assert.equal(pending.maxSelect,2);
 const choose=indices=>applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceIds:indices.map(i=>pending.candidates.find(x=>x.ref?.slot===i).choiceId)});
 assert.equal(choose([1]).ok,false);assert.equal(choose([1,1]).ok,false);
 check(choose([1,2]));assert.equal(p.graveyard.length,2);assert.equal(r.field.monsters[0],null);
 assert.equal(p.field.monsters[0].id,10000000);assert.equal(r.graveyard.some(x=>x.id===72),true);
});

test('Obelisk: destruição em massa não escolhe alvo (até outro Obelisk rival)',()=>{
 const g=fixture(),p=g.players[1],r=g.players[2];p.field.monsters[0]=card();p.field.monsters[1]=m(80);p.field.monsters[2]=m(81);
 r.field.monsters[0]=card(2);r.field.monsters[1]=m(82,2,1000);r.field.monsters[2]=m(83,2,2000,{position:'defense',faceDown:true});
 pay(g,[1,2]);assert.ok(r.field.monsters.every(x=>x===null));assert.equal(r.graveyard.length,3);
});

test('Obelisk: proteção de alvo impede Change of Heart e outros efeitos, mas Skill Drain suprime',()=>{
 const g=fixture(),p=g.players[1],r=g.players[2];r.field.monsters[0]=card(2);
 p.hand=[{id:301,name:'Change of Heart',type:'Spell Card',instanceId:'coh'}];
 const first=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(first.ok,false); assert.match(first.reason,/alvo/);
 const ref={ownerId:2,zone:'monster',slot:0,instanceId:'obelisk-2'};
 assert.equal(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:ref}).ok,false);
 r.field.monsters[1]=m(73,2);
 check(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0}));
 assert.ok(g.pendingChoice);assert.equal(g.pendingChoice.candidates.length,1);
 assert.equal(g.pendingChoice.candidates[0].card.id,73);
 // Depois de negar o efeito de Obelisk com Skill Drain, a escolha torna-se permitida.
 g.pendingChoice=null;g.players[1].hand=[{id:301,name:'Change of Heart',type:'Spell Card',instanceId:'coh2'}];
 g.players[1].field.spells[0]={id:82732705,name:'Skill Drain',type:'Trap Card',faceDown:false,activated:true,instanceId:'drain'};
 check(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0}));
 assert.ok(g.pendingChoice.candidates.some(x=>x.card.id===10000000));
});

test('Obelisk: não ataca no turno de ativação e pode atacar no turno seguinte',()=>{
 const g=fixture(),p=g.players[1];p.field.monsters[0]=card();p.field.monsters[1]=m(90);p.field.monsters[2]=m(91);
 pay(g,[1,2]);g.phase='BATTLE';
 const blocked=applyAction(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:null});assert.equal(blocked.ok,false);assert.match(blocked.reason,/Obelisco/);
 g.turn++;p.field.monsters[0].summonedThisTurn=false;p.field.monsters[0].hasAttacked=false;
 check(applyAction(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:null}));
});

test('Obelisk: pode ativar efeito novamente no mesmo turno quando há Tributos suficientes',()=>{
 const g=fixture(),p=g.players[1];p.field.monsters[0]=card();for(let i=1;i<5;i++)p.field.monsters[i]=m(100+i);
 pay(g,[1,2]);p.field.monsters[1]=m(110);p.field.monsters[2]=m(111);
 pay(g,[1,2]);assert.equal(p.field.monsters[0].id,10000000);
});

test('Obelisk: pode tributar a si próprio com outro monstro para pagar o custo',()=>{
 const g=fixture(),p=g.players[1],r=g.players[2];p.field.monsters[0]=card();p.field.monsters[1]=m(120);r.field.monsters[0]=m(121,2);
 pay(g,[0,1]);assert.equal(p.field.monsters[0],null);assert.equal(r.field.monsters[0],null);
 assert.equal(p.graveyard.filter(x=>x.id===10000000).length,1);
});

test('Obelisk: Invocado por Invocação-Especial é enviado ao cemitério na Fase Final',()=>{
 const g=fixture(),p=g.players[1];p.field.monsters[0]=card(1,{summonMethod:'special'});p.field.monsters[1]=card(1,{instanceId:'original-normal'});
 check(applyAction(g,1,{type:'SELECT_PHASE',phase:'END'}));assert.equal(p.field.monsters[0],null);assert.equal(p.field.monsters[1].id,10000000);
});

test('Obelisk: Monster Reborn realiza Invocação-Especial e envia Obelisco ao Cemitério na Fase Final',()=>{
 const g=fixture(),p=g.players[1];
 p.graveyard=[card(1,{instanceId:'obelisk-reborn'})];
 p.hand=[{id:83764718,name:'Monster Reborn',type:'Spell Card',instanceId:'reborn-obelisk',ownerId:1}];
 check(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,
   target:{ownerId:1,zone:'graveyard',index:0,instanceId:'obelisk-reborn'}}));
 assert.equal(g.pendingChoice?.type,'special_summon_position');
 check(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:'attack'}));
 const revived=p.field.monsters.find(x=>x?.id===10000000);
 assert.ok(revived);assert.equal(revived.summonMethod,'effect');
 assert.ok(viewFor(g,1).players[1].field.monsters.some(x=>x?.id===10000000));
 check(applyAction(g,1,{type:'SELECT_PHASE',phase:'END'}));
 assert.equal(p.field.monsters.some(x=>x?.id===10000000),false);
 assert.ok(p.graveyard.some(x=>x?.id===10000000));
});

test('Obelisk: Skill Drain nega proteção e ativação e impede saída na Fase Final',()=>{
 const g=fixture(),p=g.players[1];p.field.monsters[0]=card(1,{summonMethod:'special'});p.field.monsters[1]=m(130);
 p.field.monsters[2]=m(131);p.field.spells[0]={id:82732705,name:'Skill Drain',type:'Trap Card',faceDown:false,activated:true,instanceId:'drain-obelisk'};
 assert.equal(activate(g).ok,false);check(applyAction(g,1,{type:'SELECT_PHASE',phase:'END'}));assert.equal(p.field.monsters[0].id,10000000);
});
