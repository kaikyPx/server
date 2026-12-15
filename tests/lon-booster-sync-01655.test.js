'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {buildLonCandidates, VERIFIED_EFFECT_IDS, CARD_NAMES}=require('../src/game/labyrinth-of-nightmare');
const {appendNewApprovedLonCards}=require('../src/services/lon-pack-reconciliation.service');
const {filterBoosterEligibleCards}=require('../src/game/booster-banlist-policy');

function mockPool({existing=[],history=[],failOnCardId=null,found=true}={}) {
  const state={
    rows:existing.map(x=>({...x})), history:new Set(history),
    pack:{id:42,slug:'labyrinth-of-nightmare',name:'LON PERSONALIZADO',price:2500,cover:'/uploads/booster-covers/lon.webp'},
    creates:0,commits:0,rollbacks:0,releases:0
  };
  const pool={
    async execute(sql) {
      if (/^CREATE TABLE IF NOT EXISTS shop_official_pack_card_history/.test(sql)) {
        state.creates++;return [{affectedRows:0}];
      }
      throw new Error('Comando inesperado fora da transação: '+sql);
    },
    async getConnection() {
      let transaction;
      return {
        async beginTransaction(){transaction={rows:state.rows.map(row=>({...row})),history:new Set(state.history)};},
        async execute(sql,params=[]) {
          if (/^SELECT id FROM card_packs WHERE slug=/.test(sql))return [[...(found?[{id:state.pack.id}]:[])]];
          if (/^SELECT DISTINCT card_id FROM card_pack_cards/.test(sql))return [transaction.rows.map(row=>({card_id:row.card_id}))];
          if (/^SELECT card_id FROM shop_official_pack_card_history/.test(sql))return [[...transaction.history].map(card_id=>({card_id}))];
          if (/^INSERT IGNORE INTO shop_official_pack_card_history/.test(sql)) {
            transaction.history.add(params[1]);return [{affectedRows:1}];
          }
          if (/^INSERT INTO card_pack_cards/.test(sql)) {
            if (params[1]===failOnCardId)throw new Error('Falha SQL simulada');
            if(transaction.rows.some(row=>row.card_id===params[1]))throw new Error('Duplicação de card_id');
            transaction.rows.push({card_id:params[1],rarity:params[2],weight:params[3]});
            return [{affectedRows:1}];
          }
          throw new Error('SQL não simulado: '+sql);
        },
        async commit(){state.rows=transaction.rows;state.history=transaction.history;state.commits++;},
        async rollback(){state.rollbacks++;},
        release(){state.releases++;}
      };
    }
  };
  return {pool,state};
}
const cards=[
 {id:64752646,name:'Fire Princess',rarity:'super rare',weight:80},
 {id:85802526,name:'Cure Mermaid',rarity:'common',weight:875},
 {id:57579381,name:'Darklord Marie',rarity:'rare',weight:567}
];

test('01655: booster LON gerenciado recebe as cartas aprovadas que faltam, sem apagar pesos nem metadados',async()=>{
 const {pool,state}=mockPool({existing:[{card_id:83968380,rarity:'ultra rare',weight:18},{card_id:64752646,rarity:'super rare',weight:11}]});
 const before={...state.pack};
 const result=await appendNewApprovedLonCards(pool,cards);
 assert.equal(result.added,2);
 assert.deepEqual(state.rows.map(row=>row.card_id).sort((a,b)=>a-b),[83968380,64752646,85802526,57579381].sort((a,b)=>a-b));
 assert.deepEqual(state.rows.find(row=>row.card_id===64752646),{card_id:64752646,rarity:'super rare',weight:11});
 assert.deepEqual(state.pack,before);
 assert.deepEqual([...state.history].sort((a,b)=>a-b),state.rows.map(row=>row.card_id).sort((a,b)=>a-b));
 assert.equal(state.commits,1);assert.equal(state.rollbacks,0);
});

test('01655: reiniciar não duplica cartas nem altera os pesos do editor',async()=>{
 const {pool,state}=mockPool({existing:[{card_id:83968380,rarity:'rare',weight:2}]});
 const once=await appendNewApprovedLonCards(pool,cards);
 const twice=await appendNewApprovedLonCards(pool,cards);
 assert.equal(once.added,3);assert.equal(twice.added,0);
 assert.equal(state.rows.length,4);assert.equal(state.rows[0].weight,2);
});

test('01655: remoção manual no Pegasus não é revertida pelo próximo reinício',async()=>{
 const {pool,state}=mockPool();
 await appendNewApprovedLonCards(pool,cards);
 state.rows=state.rows.filter(row=>row.card_id!==85802526);
 const result=await appendNewApprovedLonCards(pool,cards);
 assert.equal(result.added,0);
 assert.equal(state.rows.some(row=>row.card_id===85802526),false);
 assert.equal(state.history.has(85802526),true);
});

test('01655: falha na inclusão de uma carta reverte todas as alterações SQL',async()=>{
 const {pool,state}=mockPool({existing:[{card_id:83968380,rarity:'rare',weight:3}],failOnCardId:85802526});
 await assert.rejects(appendNewApprovedLonCards(pool,cards),/Falha SQL simulada/);
 assert.equal(state.rows.length,1);assert.equal(state.history.size,0);
 assert.equal(state.commits,0);assert.equal(state.rollbacks,1);assert.equal(state.releases,1);
});

test('01655: sem booster existente não cria outro nem altera imagens de loja',async()=>{
 const {pool,state}=mockPool({found:false});
 const result=await appendNewApprovedLonCards(pool,cards);
 assert.deepEqual(result,{packFound:false,added:0,alreadyTracked:0});
 assert.equal(state.rows.length,0);
});

test('01655: somente raridades, pesos e IDs válidos podem ser inseridos',async()=>{
 const {pool,state}=mockPool();
 const result=await appendNewApprovedLonCards(pool,[{id:0,rarity:'common',weight:875},{id:1,rarity:'mythic',weight:875},{id:2,rarity:'rare',weight:0},cards[0],cards[0]]);
 assert.equal(result.added,1);assert.equal(state.rows[0].card_id,64752646);
});

test('01655: a identificação canônica por ID recupera cartas aprovadas com nomes antigos/portugueses e API offline',()=>{
 const entries=[
  {id:85802526,name:'Sereia Curandeira'},
  {id:64752646,name:'Princesa de Fogo'},
  {id:57579381,name:'Marie, a Decaída'},
  {id:55226821,name:'Lâmina Relâmpago'},
  {id:19230407,name:'Oferenda aos Condenados'}
 ];
 const picks=buildLonCandidates([],entries);
 assert.equal(picks.length,5);
 assert.deepEqual(picks.map(x=>x.name),['Fire Princess','Darklord Marie','Cure Mermaid','Lightning Blade','Offerings to the Doomed']);
 for(const c of picks) assert.equal(c.id,VERIFIED_EFFECT_IDS[c.name]);
 assert.equal(buildLonCandidates([], [{id:123456,name:'Lâmina Relâmpago'}]).length,0);
});

test('01655: cartas com efeitos não aprovados continuam fora do booster',()=>{
 assert.ok(CARD_NAMES.includes('Dark Necrofear'));
 const rows=[{id:99900999,name:'Dark Necrofear'}];
 const picks=buildLonCandidates([],rows);
 assert.equal(picks.length,1,'O manifesto mapeia candidatos; aprovação real é cards.is_in_game');
 const notEnabled=buildLonCandidates([],[]);
 assert.equal(notEnabled.length,0);
 const allowed=filterBoosterEligibleCards(cards, (id,name)=>({status:id===64752646?'forbidden':'unlimited'}));
 assert.equal(allowed.some(c=>c.id===64752646),false);
});

test('01655: OCGCore reconhece passcodes canônicos de efeitos LON sem consulta de nome inglês',()=>{
 const {readIndex,playable}=require('../engine/ocgcore/catalog');const db=readIndex();
 for(const id of Object.values(VERIFIED_EFFECT_IDS))assert.ok(playable(db.get(id)),String(id));
 assert.equal(VERIFIED_EFFECT_IDS['Fire Princess'],64752646);
});

test('01655: loja reconcilia LON gerenciado sem desativar sincronização dos demais boosters',()=>{
 const src=fs.readFileSync(path.join(__dirname,'../src/services/shop.service.js'),'utf8');
 assert.match(src,/if \(managedSlugs\.has\(LON_SET_SLUG\)\)/);
 assert.match(src,/appendNewApprovedLonCards\(pool, approved, LON_SET_SLUG\)/);
 assert.match(src,/if \(!managedSlugs\.has\(LON_SET_SLUG\)\)/);
 assert.match(src,/filterBoosterEligibleCards\(buildLonCandidates\(remoteCards, enabledRows\)\)/);
});
