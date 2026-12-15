import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { PromptPanel, type Names } from '../src/features/duel/ocgcore/PromptPanel';
import { OcgSelectedActions } from '../src/features/duel/components/ocg/OcgSelectedActions';
const names: Names = {
  123: {cardId:123,name:'Monstro A',description:null,imageUrl:'/a.webp',atk:1800,def:0},
  456: {cardId:456,name:'Monstro B',description:null,imageUrl:'/b.webp',atk:-2,def:1200},
  34124316:{cardId:34124316,name:'Cyber Jar',description:null,imageUrl:'/jar.webp'},
};
function render(code:unknown, positions:number, disabled=false, records=names){
 const q=new QueryClient({defaultOptions:{queries:{retry:false}}});
 try { return renderToStaticMarkup(<QueryClientProvider client={q}><PromptPanel p={{kind:'selectPosition',player:0,code,positions}} names={records} disabled={disabled} send={()=>{}}/></QueryClientProvider>); } finally {q.clear();}
}
test('Cyber Jar displays current monster, art and original ATK/DEF; only legal choices',()=>{
 const h=render(123,9);assert.match(h,/Monstro A/);assert.match(h,/\/a.webp/);assert.match(h,/ATK 1800 \/ DEF 0/);assert.match(h,/>Ataque F\/Cima<\/button>/);assert.match(h,/>Defesa baixada<\/button>/);assert.doesNotMatch(h,/Cyber Jar|Monstro B|Defesa F\/Cima|Ataque baixado/);
});
test('successive position prompt uses its own card and unknown ATK stays unknown',()=>{
 const h=render(456,5);assert.match(h,/Monstro B/);assert.match(h,/\/b.webp/);assert.match(h,/ATK \? \/ DEF 1200/);assert.match(h,/Defesa F\/Cima/);assert.doesNotMatch(h,/Monstro A|\/a.webp|Defesa baixada/);
});
test('masked or malformed identity never renders known card or art',()=>{
 for(const code of [0,undefined,-1,'123',4294967296]){const h=render(code,9);assert.match(h,/Carta oculta/);assert.doesNotMatch(h,/Monstro A|Monstro B|Cyber Jar|\/a.webp|\/b.webp|ATK 1800/);}
});
test('missing metadata uses only the disclosed code and does not invent stats',()=>{const h=render(999,5,false,{});assert.match(h,/Carta #999/);assert.match(h,/\/api\/deck-share-art\/999/);assert.doesNotMatch(h,/ATK|Monstro A/);});
test('all allowed position flags and disabled state are preserved',()=>{const h=render(123,15,true);assert.equal((h.match(/disabled=""/g)||[]).length,4);for(const label of ['Ataque F/Cima','Defesa F/Cima','Ataque baixado','Defesa baixada'])assert.ok(h.includes(label));});
test('position prompt no longer renders duplicate inline buttons from selected card',()=>{
 const q=new QueryClient({defaultOptions:{queries:{retry:false}}});
 try{assert.equal(renderToStaticMarkup(<QueryClientProvider client={q}><OcgSelectedActions prompt={{kind:'selectPosition',player:0,code:123,positions:9}} selection={null} offboard={[]} names={names} opponentHasMonsters={false} isMyTurn phase="MAIN1" ownSeat={0} send={()=>{}} choose={()=>{}}/></QueryClientProvider>),'');}finally{q.clear();}
});
