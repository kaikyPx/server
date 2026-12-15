import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PromptPanel, choiceLocationLabel, type Names } from '../src/features/duel/ocgcore/PromptPanel';
import { ArenaPileModal } from '../src/features/duel/components/board/ArenaPileModal';
import type { DuelPlayerState } from '../src/features/duel/types/duel.types';
const names:Names={123:{cardId:123,name:'Monstro A',description:null,imageUrl:'/a.webp'},456:{cardId:456,name:'Monstro B',description:null,imageUrl:'/b.webp'}};
const render=(element:React.ReactNode)=>{const q=new QueryClient();try{return renderToStaticMarkup(<QueryClientProvider client={q}>{element}</QueryClientProvider>);}finally{q.clear();}};
test('selection labels are relative to the deciding player, including both cemeteries',()=>{
 for(const player of [0,1] as const){const h=render(<PromptPanel p={{kind:'selectCard',player,min:1,max:1,cards:[{code:123,card:{controller:player,location:16,sequence:0}},{code:456,card:{controller:1-player,location:16,sequence:0}}]}} names={names} disabled={false} send={()=>{}}/>);assert.match(h,/Seu cemitério · 1/);assert.match(h,/Cemitério do oponente · 1/);assert.match(h,/Monstro A/);assert.match(h,/Monstro B/);}
 assert.equal(choiceLocationLabel({controller:1,location:2},0),'Mão do oponente');assert.equal(choiceLocationLabel({controller:0,location:32,sequence:2},0),'Suas banidas · 3');assert.equal(choiceLocationLabel({controller:1,location:64},0),'Extra Deck do oponente');assert.equal(choiceLocationLabel({controller:1,location:4,sequence:2},0),'Monstros do oponente · 3');assert.equal(choiceLocationLabel({location:16,sequence:0},0),'Cemitério · 1');
});
test('graveyard target uses actual index, not reversed list index, name or duplicate card ID',()=>{
 const player=(id:number)=>({id,username:`Jogador${id}`,graveyard:[{id:123,index:0,name:'Monstro A',imageUrl:'/a.webp'},{id:123,index:1,name:'Monstro A',imageUrl:'/a.webp'},{id:456,index:2,name:'Monstro B',imageUrl:'/b.webp'}],banished:[],field:{monsters:[],spells:[]}} as unknown as DuelPlayerState);
 const me=player(11),opponent=player(22),targets=[{zone:'graveyard',ownerId:22,slot:1}];
 const h=render(<ArenaPileModal pileModal={{owner:'opponent',kind:'graveyard',inspectedIndex:null}} me={me} opponent={opponent} targets={targets} onClose={()=>{}} onInspectIndex={()=>{}}/>);
 assert.equal((h.match(/ALVO DO EFEITO/g)||[]).length,1);assert.match(h,/md-grave-target" data-arena-inspect-index="1"/);assert.doesNotMatch(h,/md-grave-target" data-arena-inspect-index="[02]"/);
 const own=render(<ArenaPileModal pileModal={{owner:'me',kind:'graveyard',inspectedIndex:null}} me={me} opponent={opponent} targets={targets} onClose={()=>{}} onInspectIndex={()=>{}}/>);assert.doesNotMatch(own,/ALVO DO EFEITO/);
 const cleared=render(<ArenaPileModal pileModal={{owner:'opponent',kind:'graveyard',inspectedIndex:null}} me={me} opponent={opponent} targets={[]} onClose={()=>{}} onInspectIndex={()=>{}}/>);assert.doesNotMatch(cleared,/ALVO DO EFEITO/);
});
