import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import MissionsPage, {MissionsDashboard, missionPrizes, missionState} from '../src/features/missions/pages/MissionsPage';
import type {MissionProgressItem} from '../src/features/missions/services/missions.service';
import type {ResolvedSectionHero} from '../src/lib/useSectionHero';
import {queryKeys} from '../src/lib/queryClient';
const hero:ResolvedSectionHero={imageUrl:null,imageFocus:'center',eyebrow:null,titlePrefix:null,titleAccent:null,description:null,customized:false};
const items:MissionProgressItem[]=[
{id:1,title:'Vença três duelos',description:'Objetivo ranqueado',metric:'ranked_wins',cadence:'daily',target:3,progress:3,ready:true,reward:{coins:350,diamonds:12}},
{id:2,title:'Abra boosters',metric:'boosters',cadence:'daily',target:2,progress:2,claimed:true,ready:true,reward:{packSlug:'lob',packQuantity:2},rewardVisuals:[{type:'pack',label:'Legend of Blue Eyes',imageUrl:'/assets/rewards/pack-lob.svg',quantity:2}]},
{id:3,title:'Visite a arena',metric:'duels',cadence:'daily',target:5,progress:2,ready:false,reward:{chips:3}},
{id:4,title:'Objetivo semanal único',cadence:'weekly',target:6,progress:1,reward:{randomCards:[{quantity:1,rarity:'rare'}]}},
{id:5,title:'Objetivo mensal único',cadence:'monthly',target:10,progress:0,reward:{coins:1000}}
];
const noop=()=>{};
function render(cadence:MissionProgressItem['cadence']='daily', overrides:Partial<React.ComponentProps<typeof MissionsDashboard>>={}) {return renderToStaticMarkup(<MemoryRouter><section id="view-missoes" className="view active md-missions-aaa"><MissionsDashboard missions={items} hero={hero} cadence={cadence} onCadence={noop} busy={false} pending={false} error={false} refreshing={false} onClaim={noop} onRefresh={noop} onCalendar={noop} {...overrides}/></section></MemoryRouter>);}
function btn(markup:string,label:string){return (markup.match(/<button[^>]*>/g)||[]).find(s=>s.includes(`aria-label="${label}"`))||'';}
test('renderiza apenas a categoria selecionada, com contagem real e estados de resgate',()=>{const html=render();assert.match(html,/2 \/ 3/);assert.match(html,/1 recebida\(s\)/);assert.match(html,/aria-pressed="true"/);assert.doesNotMatch(html,/Objetivo semanal único|Objetivo mensal único/);assert.ok(btn(html,'Resgatar: Vença três duelos'));assert.doesNotMatch(btn(html,'Resgatar: Vença três duelos'),/disabled/);assert.match(btn(html,'Resgatada: Abra boosters'),/disabled/);assert.match(btn(html,'Em andamento: Visite a arena'),/disabled/);assert.match(html,/Disponível para resgate na lista/);});
test('semanais e mensais mostram somente seus objetivos e seus prêmios',()=>{const week=render('weekly');assert.match(week,/Objetivo semanal único/);assert.match(week,/Carta aleatória rare/);assert.doesNotMatch(week,/Vença três duelos|Objetivo mensal único/);const month=render('monthly');assert.match(month,/Objetivo mensal único/);assert.doesNotMatch(month,/Objetivo semanal único/);});
test('recompensas combinadas reais, quantidade exata e arte do catálogo, sem duplicar',()=>{assert.deepEqual(missionPrizes(items[0]).map(p=>[p.label,p.quantity]),[['Ouro',350],['Diamantes',12]]);assert.equal(missionPrizes(items[1]).length,1);assert.equal(missionPrizes(items[1])[0].quantity,2);assert.match(render(),/pack-lob.svg/);assert.match(render(),/×350/);assert.match(render(),/×12/);assert.equal(missionPrizes({...items[0],reward:{coins:0,diamonds:0}}).length,0);});
test('recompensas antigas sem arte usam fallback e preservam todos os tipos',()=>{const p=missionPrizes({...items[0],reward:{packSlug:'mrd',packQuantity:3,cosmetics:['frame'],cards:[{cardId:42,quantity:2}],randomCards:[{rarity:'rare',quantity:4}]}});assert.deepEqual(p.map(x=>[x.kind,x.quantity]),[['pack',3],['random-card',4],['cosmetic',1],['card',2]]);assert.ok(p.every(x=>x.src.endsWith('metaduel-emblem.svg')));});
test('busy impede todos os resgates e estado claimed prevalece sobre ready',()=>{assert.match(btn(render('daily',{busy:true}),'Resgatar: Vença três duelos'),/disabled/);assert.equal(missionState(items[1]).ready,false);assert.equal(missionState({...items[0],ready:false}).ready,false);});
test('vazio, carregamento e erro são estados distintos',()=>{assert.match(render('daily',{missions:[]}),/Nenhuma missão ativa/);assert.match(render('daily',{pending:true,missions:[]}),/Carregando missões/);assert.match(render('daily',{error:true,missions:[]}),/Não foi possível carregar/);});
test('capa configurada, links e calendário continuam presentes',()=>{const html=render('daily',{hero:{...hero,imageUrl:'/uploads/site-posters/custom.webp',imageFocus:'right',titlePrefix:'Desafios',titleAccent:'Especiais',customized:true}});assert.match(html,/custom.webp/);assert.match(html,/data-focus="right"/);assert.match(html,/Desafios <em>Especiais/);assert.match(html,/Calendário diário/);assert.match(html,/href="\/passe"/);assert.match(html,/md-missions-refresh/);});
test('página real mantém integração com query cache e abre na categoria diária',()=>{const q=new QueryClient({defaultOptions:{queries:{staleTime:Infinity,retry:false}}});q.setQueryData(queryKeys.missions.all,{ok:true,missions:items});q.setQueryData(['home','overview'],{sectionHeroes:[]});const html=renderToStaticMarkup(<QueryClientProvider client={q}><MemoryRouter><MissionsPage/></MemoryRouter></QueryClientProvider>);assert.match(html,/id="view-missoes"/);assert.match(html,/Vença três duelos/);assert.doesNotMatch(html,/Objetivo semanal único/);q.clear();});
