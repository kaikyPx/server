'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createRequire} = require('node:module');
const vm = require('node:vm');
const {ATTRIBUTES, normalizeTournamentAttribute, validateTournamentAttribute} = require('../src/game/tournament-attribute');
const {createTournamentBanlist, parseTournamentBanlist, validateTournamentDeck} = require('../src/game/tournament-banlist');
const fire={card_id:10,name:'Flame',card_type:'Effect Monster',attribute_value:'FIRE'};
const water={card_id:11,name:'Water',card_type:'Normal Monster',attribute_value:'WATER'};
const fusion={card_id:12,name:'Fusion',card_type:'Fusion Monster',attribute_value:'FIRE'};
const spell={card_id:13,name:'Spell',card_type:'Spell Card',attribute_value:null};
const trap={card_id:14,name:'Trap',card_type:'Trap Card',attribute_value:null};
const catalog=[fire,water,fusion,spell,trap].map(c=>({...c,id:c.card_id,is_in_game:1}));
const snapshot={...createTournamentBanlist(catalog,{mode:'unlimited',overrides:[{cardId:13,status:'forbidden'}]}),requiredAttribute:'FIRE'};
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
function service(pool, rules=snapshot){
 const file=path.join(root,'src/services/tournament.service.js'); const m={exports:{}}; const req=createRequire(file);
 const fake=id=>id==='../config/database'?{pool}:id==='./tournament-banlist.service'?{ensureTournamentBanlist:async()=>{},loadTournamentBanlist:async()=>rules}:req(id);
 vm.runInThisContext(`(function(require,module,exports){${read('src/services/tournament.service.js')}\n})`,{filename:file})(fake,m,m.exports);
 return m.exports;
}
test('seven attributes available exclusively in special events; legacy and normal unrestricted',()=>{
 assert.equal(Object.keys(ATTRIBUTES).length,7);
 for(const key of Object.keys(ATTRIBUTES)) assert.equal(normalizeTournamentAttribute(key,'special'),key);
 for(const category of ['weekly','monthly','flash']) {assert.throws(()=>normalizeTournamentAttribute('FIRE',category),/especiais/);assert.equal(normalizeTournamentAttribute(null,category),null);}
 for(const bad of ['fire','WIND,EARTH','__proto__',[],42]) assert.throws(()=>normalizeTournamentAttribute(bad));
 assert.doesNotThrow(()=>validateTournamentAttribute([water],null));
});
test('FIRE normal/effect/fusion and spell/trap allowed; no exceptions for ritual, extra or side',()=>{
 assert.doesNotThrow(()=>validateTournamentAttribute([fire,fusion,spell,trap,{...fire,card_type:'Ritual Effect Monster'}],'FIRE'));
 for(const section of ['main','extra','side']) assert.throws(()=>validateTournamentAttribute([{...water,deck_section:section}],'FIRE'),/Water.*Fogo/);
 for(const type of ['Fusion Monster','Ritual Monster','Synchro Monster','XYZ Monster','Link Monster','Pendulum Effect Monster']) assert.throws(()=>validateTournamentAttribute([{...water,card_type:type}],'FIRE'));
 assert.throws(()=>validateTournamentAttribute([{...fire,attribute_value:null}],'FIRE'));
 assert.throws(()=>validateTournamentAttribute([{...fire,card_type:null}],'FIRE'));
});
test('spell/trap attribute exemption does not override banlist',()=>{
 assert.doesNotThrow(()=>validateTournamentAttribute([spell,trap],'FIRE'));
 assert.equal(validateTournamentDeck(new Map([[13,1]]),new Map([[13,'Spell']]),snapshot).ok,false);
 assert.equal(validateTournamentDeck(new Map([[14,1]]),new Map([[14,'Trap']]),snapshot).ok,true);
});
test('snapshot roundtrip retains attribute and legacy remains valid',()=>{
 assert.equal(parseTournamentBanlist(JSON.stringify(snapshot)).requiredAttribute,'FIRE');
 assert.equal(parseTournamentBanlist(JSON.stringify(createTournamentBanlist(catalog))).requiredAttribute,undefined);
 assert.throws(()=>parseTournamentBanlist({...snapshot,requiredAttribute:'ANY'}));
});
function deckConnection(cards){return {execute:async sql=>{
 if(sql.includes('FROM decks d'))return [[{id:5,name:'Deck',main_count:40,extra_count:0,side_count:0,disabled_count:0}]];
 if(sql.includes('FROM deck_cards dc WHERE'))return [[]];
 if(sql.includes('FROM deck_cards dc JOIN cards'))return [cards.map(c=>({...c,quantity:1}))];
 throw Error(sql);
}};}
test('real service validates registered deck against saved attribute and banlist',async()=>{
 const svc=service({});
 assert.equal((await svc.validateOwnedDeck(deckConnection([fire,trap]),1,5,9)).id,5);
 await assert.rejects(()=>svc.validateOwnedDeck(deckConnection([water]),1,5,9),/Water.*Fogo/);
 await assert.rejects(()=>svc.validateOwnedDeck(deckConnection([fire,spell]),1,5,9),/banlist/);
 assert.equal((await service({},null).validateOwnedDeck(deckConnection([water]),1,5,9)).id,5);
});
test('creation persists attribute in same snapshot transaction, without affecting normal banlist',async()=>{
 let saved, commits=0;
 const connection={beginTransaction:async()=>{},commit:async()=>{commits++},rollback:async()=>{},release:()=>{},execute:async(sql,params)=>{
 if(sql.includes('SELECT id FROM users'))return [[{id:1}]];
 if(sql.includes('COUNT(*) AS amount'))return [[{amount:0}]];
 if(sql.includes('SELECT id FROM cards'))return [[{id:10},{id:11},{id:12}]];
 if(sql.includes('INSERT INTO tournaments'))return [{insertId:123}];
 if(sql.includes('SELECT id,name,is_in_game'))return [catalog];
 if(sql.includes('INSERT INTO tournament_banlists'))saved=JSON.parse(params[1]);
 return [{affectedRows:1}];
 }};
 const svc=service({getConnection:async()=>connection});
 const base={title:'Torneio Fogo',category:'special',requiredAttribute:'FIRE',startsAt:new Date(Date.now()+3600000).toISOString(),maxPlayers:8,firstPlaceCardId:10,secondPlaceCardId:11,thirdPlaceCardId:12};
 assert.equal((await svc.createTournament(1,base)).id,123);
 assert.equal(saved.requiredAttribute,'FIRE');assert.equal(commits,1);
 await assert.rejects(()=>svc.createTournament(1,{...base,category:'weekly'}),/especiais/);assert.equal(commits,1);
});
test('server validates at deck save and launch, independent of React',()=>{
 assert.match(read('src/routes/decks.routes.js'),/validateTournamentAttribute\(found, customRules\?\.requiredAttribute\)/);
 assert.match(read('src/sockets/duel.socket.js'),/validateTournamentAttribute\(rows, snapshot\?\.requiredAttribute\)/);
 assert.match(read('src/routes/tournaments.routes.js'),/validateOwnedDeck\(connection, Number\(req\.user\.id\), deckId, tournamentId\)/);
 assert.match(read('src/services/tournament-hub-016153.service.js'),/Torneios de atributo devem permanecer/);
});
