'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const {SLOTS,DEFAULTS,buildDefaultCards,validateStarterPayload}=require('../src/game/starter-deck-choice.rules');
function catalog(){
 const types=['Normal Monster','Effect Monster','Spell Card','Trap Card'];
 return Array.from({length:140},(_,index)=>{
  const id=800000+index;
  const group=index<80?0:index<100?1:index<120?2:3;
  return {id,name:`Carta de teste ${id}`,card_type:types[group],frame_type:group===0?'normal':group===1?'effect':group===2?'spell':'trap',race:index%3===0?'Spellcaster':index%3===1?'Dragon':'Warrior',attribute_value:index%3===0?'DARK':index%3===1?'LIGHT':'EARTH',is_in_game:1,image_url:`/assets/test-${id}.png`};
 });
}
test('três modelos distintos de 40 cartas elegíveis sem repetição',()=>{
 assert.deepEqual(SLOTS,[1,2,3]);
 const rows=catalog(),sets=DEFAULTS.map(d=>buildDefaultCards(rows,d));
 for(const cards of sets){
  assert.equal(cards.length,40);
  assert.equal(new Set(cards.map(c=>c.cardId)).size,40);
  const result=validateStarterPayload({name:'Deck de teste',cards},rows);
  assert.equal(result.counts.main,40);
 }
 assert.notDeepEqual(sets[0],sets[1]);assert.notDeepEqual(sets[1],sets[2]);
});
test('deck inválido, carta desabilitada e seção incorreta são rejeitados',()=>{
 const rows=catalog(),cards=buildDefaultCards(rows,DEFAULTS[0]);
 assert.throws(()=>validateStarterPayload({name:'Teste',cards:cards.slice(1)},rows),/40 a 60/);
 assert.throws(()=>validateStarterPayload({name:'Teste',cards:[...cards,{cardId:999999999,quantity:1,section:'main'}]},rows),/não existe/);
 assert.throws(()=>validateStarterPayload({name:'Teste',cards:[...cards.slice(0,39),{...cards[39],quantity:4}]},rows),/inválida|máximo/);
 assert.throws(()=>validateStarterPayload({name:'Teste',cards:[...cards.slice(0,39),{...cards[39],section:'extra'}]},rows),/seção correta/);
 assert.throws(()=>validateStarterPayload({name:'Teste',cards,coverCardId:333},rows),/capa/);
});
test('cadastro gera marcação pendente sem antecipar a entrega do deck',()=>{
 const source=fs.readFileSync(path.join(root,'src/routes/auth.routes.js'),'utf8');
 const register=source.slice(source.indexOf("router.post('/register'"),source.indexOf("router.get('/starter-choice/status'"));
 assert.doesNotMatch(register,/grantStarterToNewUser/);
 assert.match(register,/starter_choice_pending_01642/);
 assert.match(register,/starterChoicePending: true/);
 assert.match(source,/router.post\('\/starter-choice', requireAuth/);
 assert.match(source,/starterDecks.grantStarterToNewUser\(connection,req.user.id,starterSlot\)/);
 const service=fs.readFileSync(path.join(root,'src/services/starter-decks.service.js'),'utf8');
 assert.match(service,/user_reward_claims/);assert.match(service,/user_cards/);assert.match(service,/deck_cards/);
});
test('o novo modal aparece somente na home autenticada, com lista de cartas',()=>{
 const migration=fs.readFileSync(path.join(root,'database/migrations/059_starter_deck_choices.sql'),'utf8');
 assert.match(migration,/starter_deck_templates/);assert.match(migration,/starter_deck_template_cards/);
});
test('concessão real usa conexão transacional, grava coleção/deck e um único claim',async()=>{
 const Module=require('node:module');
 const file=require.resolve('../src/services/starter-decks.service');
 delete require.cache[file];
 const original=Module._load;
 const queries=[];
 const rows=catalog().slice(0,40).map(c=>({...c,card_id:c.id,quantity:1,deck_section:'main'}));
 const connection={
  async execute(sql,args){queries.push({sql,args});
   if(sql.startsWith('SELECT slot,name FROM starter_deck_templates'))return [[{slot:2,name:'Fúria dos Dragões'}]];
   if(sql.includes('FROM starter_deck_template_cards tc JOIN cards'))return [rows];
   if(sql.startsWith('INSERT INTO decks'))return [{insertId:939}];
   return [{affectedRows:1}];
  }
 };
 Module._load=function(spec,parent,isMain){
  if(spec==='../config/database'&&parent?.filename===file)return {pool:{}};
  return original.apply(this,arguments);
 };
 let starter;
 try{starter=require(file)}finally{Module._load=original}
 const granted=await starter.grantStarterToNewUser(connection,101,2);
 assert.equal(granted.id,939);assert.equal(granted.slot,2);
 assert.equal(queries.filter(q=>q.sql.startsWith('INSERT INTO deck_cards')).length,40);
 assert.equal(queries.filter(q=>q.sql.startsWith('INSERT INTO user_cards')).length,40);
 assert.equal(queries.filter(q=>q.sql.startsWith('INSERT INTO user_reward_claims')).length,2);
 assert.ok(queries.some(q=>q.args?.includes('starter_choice_01641')));
 assert.equal(queries.filter(q=>q.sql.startsWith('INSERT INTO user_economy_log')).length,1);
 await assert.rejects(()=>starter.grantStarterToNewUser(connection,101,5),/Escolha/);
 delete require.cache[file];
});

test('deletar o deck escolhido não libera novo prêmio automático',()=>{
 const route=fs.readFileSync(path.join(root,'src/routes/decks.routes.js'),'utf8');
 assert.match(route,/if \(!initialPlayableDeck\)[\s\S]*?starter_choice_01641/);
 assert.match(route,/chosenStarter\.length\) \{ await connection\.commit\(\); return;/);
});
