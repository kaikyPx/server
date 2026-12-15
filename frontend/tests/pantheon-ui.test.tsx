import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import PantheonPage from '../src/features/pantheon/PantheonPage';
import PantheonTab from '../src/features/admin/tabs/PantheonTab';
import RewardMailPage from '../src/features/reward-mail/RewardMailPage';
import {PantheonProfile} from '../src/features/pantheon/PantheonProfile';
import {PEGASUS_TABS} from '../src/features/admin/types/admin.types';
import {queryKeys} from '../src/lib/queryClient';
import type {PantheonHub} from '../src/features/pantheon/types';
const now=Date.now();const season={id:1,title:'Ascensão do Faraó',status:'active' as const,startsAt:new Date(now-1000).toISOString(),endsAt:new Date(now+86400000).toISOString()};
const classes=[{key:'beginner',name:'Duelista Iniciante',min:0},{key:'pharaoh',name:'Faraó Lendário',min:260},{key:'king',name:'Rei dos Jogos',min:300}];const king={user_id:7,username:'Duelista',placement:1,points:301,wins:302,losses:1,class_key:'king'};const reward={id:2,title:'Medalha Suprema',placement_from:1,placement_to:1,class_key:null,image_url:'/uploads/pantheon/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.svg',items:[],structures:[]};const award={mail_id:5,title:'Medalha Suprema',image_url:reward.image_url,season_title:season.title,season_id:1};const hub:PantheonHub={season,seasons:[season],classes,players:[king],me:king,rewards:[reward],awards:[award]};
function render(element:React.ReactElement,seed:(q:QueryClient)=>void){const q=new QueryClient({defaultOptions:{queries:{retry:false}}});seed(q);try{return renderToStaticMarkup(<QueryClientProvider client={q}><MemoryRouter>{element}</MemoryRouter></QueryClientProvider>);}finally{q.clear();}}
test('Pantheon shows real king, points, rewards and personal rank',()=>{const h=render(<PantheonPage/>,q=>q.setQueryData(['pantheon',''],hub));for(const label of ['PANTHEON','Duelista','301 PTS','Rei dos Jogos','Medalha Suprema','Ascensão do Faraó','Hierarquia'])assert.ok(h.includes(label),label);assert.doesNotMatch(h,/Trono vago/);});
test('vacant throne and no fake standings when empty',()=>{const h=render(<PantheonPage/>,q=>q.setQueryData(['pantheon',''],{...hub,season:null,seasons:[],players:[],me:null,rewards:[],awards:[]}));assert.match(h,/Trono vago/);assert.match(h,/Nenhum resultado ranqueado PvP/);});
test('Pegasus panel active, reward editor and PNG/SVG upload',()=>{assert.ok(PEGASUS_TABS.some(t=>t.id==='pantheon'));const h=render(<PantheonTab/>,q=>{q.setQueryData(['admin','pantheon',''],hub);q.setQueryData(['admin','reward-mail','options'],{cosmetics:[],cards:[],packs:[],structures:[]});});for(const label of ['panel active md-mail-admin','Iniciar temporada de 30 dias','Rei dos Jogos','image/png,image/svg+xml','Medalha Suprema','Cadastrar prêmio'])assert.ok(h.includes(label),label);});
test('profile displays claimed awards and class',()=>{const h=render(<PantheonProfile userId={7}/>,q=>q.setQueryData(['pantheon','profile',7],hub));assert.match(h,/Rei dos Jogos/);assert.match(h,/Medalha Suprema/);});
test('trophy-only mail has a reward and can be claimed',()=>{const h=render(<RewardMailPage/>,q=>{q.setQueryData(queryKeys.auth.session,{id:7,username:'Duelista'});q.setQueryData(['reward-mail','list',7,false,1],{page:1,hasMore:false,messages:[{id:5,title:'Medalha Suprema',message:'Parabéns',createdAt:season.startsAt,claimedAt:null,items:[],structures:[],pantheonTrophy:{title:'Medalha Suprema',imageUrl:reward.image_url}}]});});assert.match(h,/Resgatar recompensas/);assert.match(h,/\/uploads\/pantheon\//);});

// Each class uses the same new emblem throughout the page and profile.
test('all eight Pantheon classes use optimized emblems, including the vacant throne and profile',()=>{
 const allClasses=[{key:'beginner',name:'Duelista Iniciante',min:0},{key:'gladiator',name:'Gladiador de Batalhas',min:20},{key:'hunter',name:'Caçador de Raridades',min:50},{key:'elite',name:'Duelista de Elite',min:90},{key:'shadow',name:'Duelista das Sombras',min:140},{key:'relic',name:'Mestre das Relíquias',min:200},{key:'pharaoh',name:'Faraó Lendário',min:260},{key:'king',name:'Rei dos Jogos',min:300}];
 const players=allClasses.map((c,i)=>({...king,user_id:100+i,username:c.name,placement:8-i,points:c.min,class_key:c.key}));
 const data={...hub,classes:allClasses,players,me:players[0]};
 const h=render(<PantheonPage/>,q=>q.setQueryData(['pantheon',''],data));
 for(const c of allClasses){const url=`/assets/pantheon-emblems/${c.key}.webp`;assert.ok(h.split(url).length>=3,c.key);}
 assert.doesNotMatch(h,/\/assets\/pantheon\/[^" ]+\.svg/);
 const profile=render(<PantheonProfile userId={100}/>,q=>q.setQueryData(['pantheon','profile',100],data));assert.ok(profile.includes('/assets/pantheon-emblems/beginner.webp'));
 const vacant=render(<PantheonPage/>,q=>q.setQueryData(['pantheon',''],{...data,players:[],me:null}));assert.ok(vacant.includes('/assets/pantheon-emblems/king.webp'));
});

test('AAA page exposes class filters, pagination, season history, actual rate and reward link',()=>{
 const players=Array.from({length:25},(_,i)=>({...king,user_id:i+1,username:`Tester_${i+1}`,placement:i+1,class_key:i===0?'king':'pharaoh'}));
 const h=render(<PantheonPage/>,q=>q.setQueryData(['pantheon',''],{...hub,players,me:{...king,user_id:1000,placement:101,points:-2,wins:2,losses:4,class_key:'beginner'}}));
 for(const label of ['ph-aaa','Histórico de temporadas','Buscar duelista por nickname','Filtrar por classe','Próxima página','#101 na temporada','33,3%','Faltam 260 pts','Ver recompensas','Tester_12'])assert.ok(h.includes(label),label);
 assert.doesNotMatch(h,/Tester_13/);assert.match(h,/href="\/recompensas"/);assert.equal((h.match(/aria-pressed="false"/g)||[]).length,classes.length);
});
test('archived season never presents days remaining or fabricated new prizes',()=>{
 const h=render(<PantheonPage/>,q=>q.setQueryData(['pantheon',''],{...hub,season:{...season,status:'finished'},rewards:[]}));assert.match(h,/Temporada encerrada/);assert.doesNotMatch(h,/dias restantes/);assert.match(h,/Premiações ainda não cadastradas/);
});

test('current +2/-1 rule is visible in Pantheon and Pegasus',()=>{const h=render(<PantheonPage/>,q=>q.setQueryData(['pantheon',''],hub));assert.match(h,/\+2 vitória PvP/);assert.match(h,/−1 derrota PvP/);assert.match(h,/mínimo 0/);const admin=render(<PantheonTab/>,q=>q.setQueryData(['admin','pantheon',''],hub));assert.match(admin,/vitória \+2, derrota −1/);assert.match(admin,/vitória \+3, derrota 0/);assert.match(admin,/vitória \+1, derrota −3/);assert.match(h,/IA ranqueada \+1 \/ −3/);});
