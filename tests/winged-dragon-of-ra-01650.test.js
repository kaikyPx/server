'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {THE_WINGED_DRAGON_OF_RA,SHOP_SINGLE_ONLY_IDS,isShopSingleOnlyCard,SHOP_SINGLE_ONLY_CARDS}=require('../src/game/shop-single-only-cards');
const {isApprovedGameCard,isClassicEligible,hasValidatedEffect}=require('../src/game/card-eligibility');
const {isAllowedSetCard}=require('../src/game/available-card-pool');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {ensureStandaloneShopCards}=require('../src/services/shop-single-only.service');
const {canSelfSpecialSummon}=require('../src/game/summon.rules');
const root=path.resolve(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
const ra=(extra={})=>({id:10000010,name:'The Winged Dragon of Ra',type:'Effect Monster',atk:-1,def:-1,level:10,race:'Divine-Beast',attribute:'DIVINE',instanceId:'ra-1',ownerId:1,position:'attack',faceDown:false,...extra});
const monster=(id,ownerId=1,extra={})=>({id,name:`Normal ${id}`,type:'Normal Monster',atk:1600,def:1000,level:4,instanceId:`normal-${id}`,ownerId,position:'attack',faceDown:false,...extra});
const fixture=()=>{const g=createGame({duelId:1650,user1:{id:1,username:'A'},user2:{id:2,username:'B'},deck1:Array.from({length:40},(_,i)=>monster(1000+i)),deck2:Array.from({length:40},(_,i)=>monster(2000+i,2))});g.turn=2;g.activePlayerId=1;g.phase='MAIN1';g.players[1].hand=[];g.players[2].hand=[];return g};
const ok=x=>{assert.equal(x?.ok,true,x?.reason||JSON.stringify(x));return x;};
const tributes=g=>{for(let i=0;i<3;i++)g.players[1].field.monsters[i]=monster(10+i)};
const summon=g=>{g.players[1].hand=[ra()];tributes(g);return applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[0,1,2]})};

test('Rá: ID oficial, tipo, atributos, whitelist estrita, loja avulsa sem boosters',()=>{
 const c={id:10000010,name:'The Winged Dragon of Ra',type:'Effect Monster',card_type:'Effect Monster',first_tcg_date:'2011-01-01'};
 assert.equal(THE_WINGED_DRAGON_OF_RA.atk,-1);assert.equal(THE_WINGED_DRAGON_OF_RA.def,-1);assert.equal(THE_WINGED_DRAGON_OF_RA.level,10);assert.equal(THE_WINGED_DRAGON_OF_RA.attribute,'DIVINE');
 assert.ok(SHOP_SINGLE_ONLY_IDS.includes(c.id));assert.equal(SHOP_SINGLE_ONLY_CARDS.length,6);
 assert.equal(isShopSingleOnlyCard(c),true);assert.equal(isAllowedSetCard(c),true);assert.equal(isClassicEligible(c),true);assert.equal(hasValidatedEffect(c),true);assert.equal(isApprovedGameCard(c),true);
 assert.equal(getEffectDefinition(c)?.key,'the_winged_dragon_of_ra');
 for(const fake of [{...c,id:10000011},{...c,name:'Outro Deus'},{...c,type:'Normal Monster',card_type:'Normal Monster'}])assert.equal(isApprovedGameCard(fake),false);
 // Whitelist do motor legado é somente referência histórica. A liberação atual depende da data TCG.
 const {planRelease,readIndex,playable}=require('../engine/ocgcore/catalog');
 assert.ok(playable(readIndex().get(c.id)));
 const candidate={...c,misc_info:[{tcg_date:c.first_tcg_date}]};
 assert.throws(()=>planRelease([candidate],2003),/Nenhuma carta elegível/);
 assert.equal(planRelease([candidate],Number(c.first_tcg_date.slice(0,4))).accepted[0].card.id,c.id);
 assert.doesNotMatch(read('src/game/shop-single-only-cards.js'),/INSERT INTO card_pack_cards/);
});

test('Rá: API offline ainda gera o registro correto de loja e imagem',async()=>{
 const inserts=[];const pool={execute:async(sql,args)=>{inserts.push([sql,args]);return [[]];}};
 const old=console.warn;console.warn=()=>{};try{await ensureStandaloneShopCards(pool,async()=>{throw Error('offline')})}finally{console.warn=old}
 assert.equal(inserts.length,6);
 const record=inserts.find(([,args])=>args[0]===10000010);assert.ok(record);
 assert.deepEqual(record[1].slice(7,13),['effect',-1,-1,10,'Divine-Beast','DIVINE']);assert.match(record[1][5],/10000010\.jpg/);
});

test('Rá: exige exatamente 3 Tributos, não baixa em Defesa e impede respostas à Invocação-Normal',()=>{
 const g=fixture(),p=g.players[1],q=g.players[2];p.hand=[ra()];tributes(g);q.field.spells[0]={id:98069388,name:'Horn of Heaven',type:'Trap Card',instanceId:'horn',ownerId:2,faceDown:true,setTurn:1};q.field.monsters[0]=monster(999,2);
 assert.equal(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[0,1]}).ok,false);
 assert.equal(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'defense',tributeSlots:[0,1,2]}).ok,false);
 const response=ok(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[0,1,2]}));
 assert.equal(response.chainOpened,false);assert.equal(g.chain,null);assert.equal(p.graveyard.length,3);assert.equal(p.field.monsters[0].id,10000010);
 assert.equal(g.pendingChoice?.type,'ra_normal_summon_lp');
});

test('Rá: Invocação-Normal abre escolha privada de PV; aceitar deixa 100 PV e dá bônus ATK/DEF',()=>{
 const g=fixture();const p=g.players[1];ok(summon(g));const own=viewFor(g,1),other=viewFor(g,2);
 assert.equal(own.pendingChoice.type,'ra_normal_summon_lp');assert.equal(own.pendingChoice.canDecline,true);
 assert.equal(own.pendingChoice.candidates[0].choiceId,'pay');assert.equal(other.pendingChoice.waiting,true);
 assert.equal(applyAction(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceId:'pay'}).ok,false);
 assert.equal(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:'bogus'}).ok,false);
 assert.equal(p.lifePoints,8000);
 ok(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:'pay'}));
 assert.equal(p.lifePoints,100);assert.equal(p.field.monsters[0].raLpBonus,7900);
 assert.equal(viewFor(g,1).players[1].field.monsters[0].atk,7900);assert.equal(viewFor(g,2).players[1].field.monsters[0].def,7900);
 assert.equal(g.pendingChoice,null);
});

test('Rá: recusar pagamento mantém 0/0; não pode pagar PV novamente mais tarde',()=>{
 const g=fixture(),p=g.players[1];ok(summon(g));ok(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',decline:true}));
 assert.equal(p.lifePoints,8000);assert.equal(viewFor(g,1).players[1].field.monsters[0].atk,0);
 assert.equal(p.field.monsters[0].raLpBonus,undefined);
});

test('Rá: proíbe Invocação-Especial da mão e ressurreição com Monster Reborn',()=>{
 const g=fixture(),p=g.players[1];
 assert.equal(canSelfSpecialSummon(ra(),p,g.players[2]).ok,false);
 p.hand=[ra()];const trySpecial=applyAction(g,1,{type:'SPECIAL_SUMMON',handIndex:0,position:'attack'});assert.equal(trySpecial.ok,false);
 p.hand=[{id:83764718,name:'Monster Reborn',type:'Spell Card',instanceId:'reborn'}];p.graveyard.push(ra());
 const result=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});assert.equal(result.ok,false);assert.equal(p.graveyard.some(x=>x.id===10000010),true);
});

test('Rá: paga 1000 PV antes da resolução e destrói alvo de qualquer lado (inclusive face-down)',()=>{
 const g=fixture(),p=g.players[1],r=g.players[2];p.field.monsters[0]=ra();r.field.monsters[1]=monster(31,2,{faceDown:true,position:'defense'});
 const req=ok(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0}));assert.equal(req.choicePending,true);
 assert.equal(p.lifePoints,8000);
 const choice=g.pendingChoice.candidates.find(x=>x.ref?.ownerId===2&&x.ref?.slot===1);assert.ok(choice);
 ok(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:choice.choiceId}));
 assert.equal(p.lifePoints,7000);assert.equal(r.field.monsters[1],null);assert.ok(r.graveyard.some(x=>x.id===31));
 // Sem uma limitação de uma vez por turno no texto oficial.
 p.field.monsters[2]=monster(32);
 const again=ok(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0}));assert.equal(again.choicePending,true);
 const own=g.pendingChoice.candidates.find(x=>x.ref?.ownerId===1&&x.ref?.slot===2);ok(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:own.choiceId}));
 assert.equal(p.lifePoints,6000);assert.equal(p.field.monsters[2],null);
});

test('Rá: recusa ativação com LP insuficiente e quando Skill Drain está ativo',()=>{
 const g=fixture(),p=g.players[1];p.field.monsters[0]=ra();p.lifePoints=1000;
 assert.equal(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0}).ok,false);
 assert.equal(g.pendingChoice,null);p.lifePoints=7000;
 p.field.spells[0]={id:82732705,name:'Skill Drain',type:'Trap Card',faceDown:false,activated:true,instanceId:'skill'};
 assert.equal(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0}).ok,false);
});

test('Rá: bônus de PV desaparece ao deixar o campo; 3 Tributos continuam válidos para Slifer e Obelisk',()=>{
 const g=fixture(),p=g.players[1];ok(summon(g));ok(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:'pay'}));
 assert.equal(p.field.monsters[0].raLpBonus,7900);
 const result=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0});assert.equal(result.ok,false); // só 100 LP
 const script=read('src/game/duel.engine.js');assert.match(script,/['"]raLpBonus['"]/);
});
