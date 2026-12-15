'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {buildPsvCandidates,PSV_ROWS}=require('../src/game/pharaohs-servant');
const card=(id,name,type='Normal Monster',other={})=>({id,name,type,card_type:type,first_tcg_date:'2002-10-20',race:'Warrior',attribute:'EARTH',level:4,atk:1000,def:1000,...other});
function fresh(){
 const g=createGame({duelId:1563,user1:{id:11,username:'A'},user2:{id:22,username:'B'},
  deck1:Array.from({length:40},(_,i)=>card(300000+i,'A'+i)),deck2:Array.from({length:40},(_,i)=>card(400000+i,'B'+i))});
 for(const p of Object.values(g.players)){p.hand=[];p.graveyard=[];p.banished=[];p.field.monsters.fill(null);p.field.spells.fill(null)}
 g.activePlayerId=11;g.phase='MAIN1';g.turn=3;return g;
}
function act(g,id,action){const r=applyAction(g,id,action);assert.equal(r.ok,true,`${JSON.stringify(action)}: ${r.reason}`);return r}
function pass(g){for(let i=0;i<8&&g.chain;i++)act(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(Boolean(g.chain),false)}
function placed(g,id,slot,item){g.players[id].field.spells[slot]={...item,ownerId:id,instanceId:`set-${id}-${slot}`,setTurn:1,faceDown:true};}

test('PSV auditoria: novo trio com ID canônico, cobertura dupla e booster único',()=>{
 const items=[[49587034,'Lightforce Sword','Trap Card','lightforce_sword'],[1248895,'Chain Destruction','Trap Card','chain_destruction'],[60682203,'Cold Wave','Spell Card','cold_wave']];
 const rows=items.map(([id,name,type,key])=>{const c=card(id,name,type);assert.equal(getEffectDefinition(c)?.key,key);assert.equal(hasValidatedEffect(c),true);assert.equal(isApprovedGameCard(c),true);return c});
 const pool=buildPsvCandidates([...rows,...rows],[...rows,...rows]);assert.equal(pool.length,3);
 assert.equal(pool.find(x=>x.id===49587034).rarity,'rare');assert.equal(pool.find(x=>x.id===1248895).rarity,'ultra rare');
 assert.equal(PSV_ROWS.length,105);
});
test('Lightforce Sword bane exatamente uma carta sem revelar ao oponente',()=>{
 const g=fresh();g.players[22].hand=[card(71,'Secreta 1'),card(72,'Secreta 2')];
 placed(g,11,0,card(49587034,'Lightforce Sword','Trap Card'));
 act(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});pass(g);
 assert.equal(g.players[22].hand.length,1);assert.equal(g.players[22].banished.length,1);
 assert.equal(g.players[22].banished[0].psvLightforceHidden,true);
 assert.equal(JSON.stringify(viewFor(g,11)).includes('Secreta 1'),false);
 assert.equal(JSON.stringify(viewFor(g,11)).includes('Secreta 2'),false);
});
test('Lightforce Sword exige carta na mão e Jinzo bloqueia Armadilha',()=>{
 const g=fresh();placed(g,11,0,card(49587034,'Lightforce Sword','Trap Card'));
 assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);
 g.players[22].hand=[card(72,'Alvo')];g.players[22].field.monsters[0]=card(77585513,'Jinzo','Effect Monster',{instanceId:'j',ownerId:22,faceDown:false});
 assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);
});
test('Lightforce Sword retorna na quarta Standby adversária, mesmo após a armadilha deixar campo',()=>{
 const g=fresh();g.players[22].hand=[card(72,'Alvo',{toString(){return 'Normal Monster'}})];
 placed(g,11,0,card(49587034,'Lightforce Sword','Trap Card'));
 act(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});pass(g);
 assert.equal(g.psvLightforceCards[0].standbysRemaining,4);
 for(let i=0;i<4;i++){
   g.players[11].hand=[];g.players[22].hand=[];
   g.players[11].deck=[card(701+i,'Livre')];g.players[22].deck=[card(801+i,'Livre')];
   g.players[11].field.spells[0]=null;
   g.phase='END';g.activePlayerId=11;act(g,11,{type:'ADVANCE_PHASE'});
   assert.equal(g.psvLightforceCards?.[0]?.standbysRemaining??0,Math.max(0,3-i));
   if(i<3)assert.equal(g.players[22].banished.length,1);
   if(i===3){assert.equal(g.players[22].banished.length,0);assert.equal(g.players[22].hand.some(c=>c.name==='Alvo'),true)}
   if(i<3){g.phase='END';g.activePlayerId=22;act(g,22,{type:'ADVANCE_PHASE'});}
 }
});
test('Chain Destruction remove apenas cópias do nome na mão/Deck, sem matar o invocado',()=>{
 const g=fresh();placed(g,22,0,card(1248895,'Chain Destruction','Trap Card'));
 g.players[11].hand=[card(52,'Blue One','Normal Monster',{atk:1500,instanceId:'summoned'}),card(52,'Blue One')];
 g.players[11].deck=[card(52,'Blue One'),card(53,'Else')];
 act(g,11,{type:'SUMMON',handIndex:0,position:'attack'});
 assert.ok(g.chain,'resposta de invocação deve abrir');
 act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});pass(g);
 assert.equal(g.players[11].field.monsters.filter(Boolean).length,1);
 assert.equal(g.players[11].hand.filter(x=>x.name==='Blue One').length,0);
 assert.equal(g.players[11].deck.filter(x=>x.name==='Blue One').length,0);
 assert.equal(g.players[11].graveyard.filter(x=>x.name==='Blue One').length,2);
});
test('Chain Destruction não reage a monstro com ATK acima de 2000 nem a carta baixada',()=>{
 const g=fresh();placed(g,22,0,card(1248895,'Chain Destruction','Trap Card'));
 g.players[11].hand=[card(62,'Boss','Normal Monster',{atk:2500,level:4})];
 act(g,11,{type:'SUMMON',handIndex:0,position:'attack'});
 assert.equal(g.chain,null);
 const h=fresh();placed(h,22,0,card(1248895,'Chain Destruction','Trap Card'));
 h.players[11].hand=[card(71,'Oculto')];act(h,11,{type:'SUMMON',handIndex:0,position:'defense'});
 assert.equal(h.chain,null);
});
test('Chain Destruction não ativa se Jinzo estiver ativo',()=>{
 const g=fresh();placed(g,22,0,card(1248895,'Chain Destruction','Trap Card'));
 g.players[11].field.monsters[0]=card(77585513,'Jinzo','Effect Monster',{instanceId:'jinzo',faceDown:false,ownerId:11});
 g.players[11].hand=[card(51,'Teste')];act(g,11,{type:'SUMMON',handIndex:0,position:'attack'});
 assert.equal(g.chain,null);
});
test('Cold Wave só ativa no começo da MP1 e proíbe baixar e ativar cartas de ambos jogadores',()=>{
 const g=fresh();g.players[11].hand=[card(60682203,'Cold Wave','Spell Card'),card(53,'Outra Magia','Spell Card')];
 g.players[22].hand=[card(66,'Armadilha','Trap Card')];
 act(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});pass(g);
 assert.ok(g.psvColdWave);
 assert.equal(applyAction(g,11,{type:'SET',handIndex:0}).ok,false);
 assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0}).ok,false);
 placed(g,22,0,card(49587034,'Lightforce Sword','Trap Card'));
 g.activePlayerId=22;g.turn=4;
 assert.equal(applyAction(g,22,{type:'SET',handIndex:0}).ok,false);
 assert.equal(applyAction(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);
 g.activePlayerId=11;g.turn=5;
 assert.equal(applyAction(g,11,{type:'SET',handIndex:0}).ok,true);
});
test('Cold Wave falha após outra jogada na MP1 ou na MP2',()=>{
 const g=fresh();g.players[11].hand=[card(900,'Monstro'),card(60682203,'Cold Wave','Spell Card')];
 act(g,11,{type:'SUMMON',handIndex:0,position:'attack'});if(g.chain)pass(g);
 assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0}).ok,false);
 g.phase='MAIN2';assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0}).ok,false);
});
test('Imperial Order continua colecionável e permanece proibida',()=>{
 const {getCardBanlistInfo}=require('../src/game/banlist');const c=card(61740673,'Imperial Order','Trap Card');
 assert.equal(isApprovedGameCard(c),true);assert.equal(getCardBanlistInfo(c.id,c.name).maxCopies,0);
 assert.equal(getEffectDefinition(c),null);assert.equal(buildPsvCandidates([c],[c]).length,1);
});
test('Chain Destruction também pode responder à própria Invocação sem resposta rival',()=>{
 const g=fresh();placed(g,11,0,card(1248895,'Chain Destruction','Trap Card'));
 g.players[11].hand=[card(701,'Gêmeo'),card(701,'Gêmeo')];
 act(g,11,{type:'SUMMON',handIndex:0,position:'attack'});
 assert.equal(g.chain?.priorityPlayerId,11);
 act(g,11,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});pass(g);
 assert.equal(g.players[11].graveyard.filter(x=>x.name==='Gêmeo').length,1);
});

test('Cold Wave impede vias diretas de ativação de Magias de Fusão e Ritual',()=>{
 const g=fresh();
 g.psvColdWave={turn:3,playerId:11};
 assert.equal(applyAction(g,11,{type:'FUSION_SUMMON',extraIndex:0}).ok,false);
 assert.match(applyAction(g,11,{type:'FUSION_SUMMON',extraIndex:0}).reason,/Cold Wave/);
 assert.match(applyAction(g,11,{type:'RITUAL_SUMMON',ritualMonsterHandIndex:0}).reason,/Cold Wave/);
});
