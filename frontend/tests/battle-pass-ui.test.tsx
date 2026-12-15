// Smoke test of the actual React page, with a seeded query cache; no database or network.
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { strict as assert } from 'node:assert';
import BattlePassPage from '../src/features/battle-pass/BattlePassPage';
import type { PassStatus } from '../src/features/battle-pass/model';
const now=1_800_000_000;
const levels=Array.from({length:100},(_,i)=>({level:i+1,free:{coins:100},premium:{diamonds:20}}));
const pass={id:7,revision:1,published:true,title:'Passe teste',description:'Teste',image:'',starts:now-86400,ends:now+29*86400,xpPerLevel:100,price:600,levels,missions:[{id:1,title:'Duelo',cadence:'daily' as const,metric:'ranked_duels',target:3,xp:100,progress:3,ready:true}]};
const base:PassStatus={pass,serverNow:now,level:4,xp:450,premium:false,claims:['1:free'],visuals:[]};
function render(data:PassStatus){const q=new QueryClient({defaultOptions:{queries:{staleTime:Infinity,retry:false}}});q.setQueryData(['battle-pass'],data);return renderToStaticMarkup(<QueryClientProvider client={q}><MemoryRouter><BattlePassPage/></MemoryRouter></QueryClientProvider>);}
const first=render(base);
assert.match(first,/Passe teste/);assert.match(first,/aria-label="Recebido: nível 1, trilha gratuita"/);assert.match(first,/aria-label="Resgatar: nível 2, trilha gratuita"/);assert.match(first,/aria-label="Premium: nível 2, trilha premium"/);assert.match(first,/aria-label="Bloqueado: nível 5, trilha gratuita"/);assert.equal((first.match(/md-bp-column final/g)||[]).length,1);assert.match(first,/50 \/ 100 XP/);assert.match(first,/600/);assert.match(first,/obelisk-hero.webp/);console.log('OK: trilhas, estados, preço, XP e capa de fallback');
const premium=render({...base,premium:true});assert.match(premium,/aria-label="Resgatar: nível 2, trilha premium"/);assert.match(premium,/Premium ativo/);console.log('OK: premium ativo e recompensas retroativas');
const max=render({...base,premium:true,level:100,xp:10000});assert.match(max,/Nível máximo/);assert.match(max,/96–100/);assert.equal((max.match(/md-bp-column final/g)||[]).length,1);assert.match(max,/aria-label="Resgatar: nível 100, trilha premium"/);console.log('OK: nível 100 sem duplicidade');
const empty=render({pass:null,serverNow:now,nextStart:null});assert.match(empty,/Nenhum passe ativo no momento/);console.log('OK: sem passe ativo');
const expired=render({...base,serverNow:pass.ends});assert.match(expired,/Passe encerrado/);assert.match(expired,/aria-label="Encerrado: nível 2, trilha gratuita"/);console.log('OK: passe encerrado');
const configured=render({...base,pass:{...pass,image:'/uploads/custom-pass.webp',price:725,levels:levels.map(l=>l.level===3?{...l,free:null}:l)}});assert.match(configured,/custom-pass.webp/);assert.match(configured,/725/);assert.match(configured,/Sem recompensa/);console.log('OK: capa e preço reais, níveis sem prêmio');

assert.match(first,/obelisk-mobile.webp/);assert.match(first,/divine-ticket.svg/);assert.match(first,/Prévia das missões do passe/);assert.match(first,/Ver missão: Duelo/);assert.doesNotMatch(first,/metaduel-emblem.svg/);assert.match(first,/fetchPriority="high"/i);console.log('OK: assets leves, capa responsiva e prévia de missões reais');
const themed=render({...base,pass:{...pass,image:'/assets/battle-pass/obelisk-hero.webp'}});assert.match(themed,/obelisk-mobile.webp/);assert.doesNotMatch(configured,/obelisk-mobile.webp/);console.log('OK: capa temática configurada explicitamente continua responsiva; capa personalizada preservada');
const award={kind:'medal' as const,title:'Discípulo do Obelisco',imageUrl:'/assets/trophies/trophy-gold.png'};
const withAward:PassStatus={...base,pass:{...pass,levels:levels.map(l=>l.level===2?{...l,free:{award}}:l)},visuals:[{level:2,track:'free',rewardVisuals:[{type:'medal',label:award.title,imageUrl:award.imageUrl,quantity:1}]}]};
const achievement=render(withAward);assert.match(achievement,/Discípulo do Obelisco/);assert.equal((achievement.match(/src="\/assets\/trophies\/trophy-gold.png"/g)||[]).length,1);assert.match(achievement,/aria-label="Resgatar: nível 2, trilha gratuita"/);assert.match(render({...withAward,visuals:[]}),/Discípulo do Obelisco/);console.log('OK: medalha como prêmio único, arte real, fallback e sem duplicidade');

assert.match(first,/id="view-passe"/);assert.match(first,/md-bp-shell/);assert.match(first,/md-bp-progress/);assert.match(first,/Grátis/);assert.match(first,/Premium/);assert.match(first,/30 dias/);assert.match(render({...base,pass:{...pass,starts:now-86400,ends:now+13*86400}}),/14 dias/);console.log('OK: novo layout e duração real da temporada');
