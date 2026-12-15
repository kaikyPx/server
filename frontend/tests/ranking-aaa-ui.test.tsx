import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import RankingPage,{countdown,orderedRanking} from '../src/features/ranking/pages/RankingPage';
import {queryKeys} from '../src/lib/queryClient';
const season={id:12,title:'Eclipse dos Faraós',status:'active',startAt:'2026-11-01T00:00:00Z',endAt:'2099-12-01T00:00:00Z'};
const past={...season,id:11,title:'Temporada anterior',status:'finished'};
const players=Array.from({length:25},(_,i)=>({id:i+1,rank:i+1,username:`Duelista ${i+1}`,rating:1450-i,seasonPoints:2500-i*10,wins:20,losses:5,games:25,winRate:80,avatarUrl:`/uploads/avatar-${i+1}.gif`}));
function render({empty=false,outsider=false,custom=false,ended=false,guest=false,pending=false,single=false,general=false,rating=970}: {empty?:boolean;outsider?:boolean;custom?:boolean;ended?:boolean;guest?:boolean;pending?:boolean;single?:boolean;general?:boolean;rating?:number}={}){
 const q=new QueryClient({defaultOptions:{queries:{staleTime:Infinity,retry:false}}});const selected=ended?past:season;
 q.setQueryData(queryKeys.auth.session,guest?null:{id:outsider?500:4,username:'Meu Duelista',rating,avatarUrl:'/uploads/me.gif'});
 q.setQueryData(['competitive','seasons'],{current:season,seasons:[season,past]});
 if(!pending)q.setQueryData(['ranking','active'],{season:empty?null:selected,players:empty?[]:single?players.slice(0,1):players,totalPlayers:empty?0:single?1:125,pointsPerWin:30,pointsPerLoss:-20});
 if(general)q.setQueryData(['ranking','general',outsider?500:4],{ranking:'geral',season:null,players:players.map(p=>({...p,seasonPoints:undefined,generalPoints:800-p.rank*10})),standing:outsider?{id:500,rank:125,generalPoints:-10,wins:1,losses:2,games:3,winRate:33.3}:null,totalPlayers:125});
 q.setQueryData(['competitive','season-prizes',selected.id],{prizes:[{code:'1',from:1,to:1,gold:12345,diamonds:80,trophyTitle:'Troféu Eclipse',trophyImageUrl:'/uploads/trophy.webp'}]});
 if(outsider)q.setQueryData(['profile','season-standing',500,selected.id],{standing:{rank:125,seasonPoints:1010,games:5,wins:2,losses:3,winRate:40}});
 q.setQueryData(['home','overview'],{sectionHeroes:custom?[{pageKey:'ranking',published:true,imageUrl:'/uploads/site-posters/12345678901234567890123456789012.webp',imagePosition:'right',title:'Hall lendário',description:'Capa configurada'}]:[]});
 try{return renderToStaticMarkup(<QueryClientProvider client={q}><MemoryRouter initialEntries={[general?'/ranking?season=general':'/ranking']}><RankingPage/></MemoryRouter></QueryClientProvider>);}finally{q.clear();}
}
test('pódio mantém ordem visual prata, ouro e bronze e pontos oficiais',()=>{const h=render();assert.ok(h.indexOf('ra-place-2')<h.indexOf('ra-place-1'));assert.ok(h.indexOf('ra-place-1')<h.indexOf('ra-place-3'));assert.match(h,/2\.500/);assert.match(h,/avatar-1.gif/);assert.match(h,/Eclipse dos Faraós/);});
test('patente global distinta de pontuação sazonal e linha pessoal',()=>{const h=render();assert.match(h,/970 PTS/);assert.match(h,/Faltam 1\.031 pontos para Campeão/);assert.match(h,/id="ranking-my-rating">2\.470/);assert.match(h,/class="ra-self"/);assert.match(h,/VOCÊ/);});
test('posição individual fora da lista',()=>{const h=render({outsider:true});assert.match(h,/#125/);assert.match(h,/id="ranking-my-rating">1\.010/);assert.doesNotMatch(h,/class="ra-self"/);});
test('paginação e total real, sem simular jogadores ausentes',()=>{const h=render();assert.match(h,/25 de 125 duelistas carregados/);assert.match(h,/Ver todos \(25\)/);assert.match(h,/aria-label="Próxima página"/);assert.doesNotMatch(h,/Duelista 25/);});
test('prêmios reais e regras diferenciadas de bot',()=>{const h=render();assert.match(h,/12\.345 Ouro/);assert.match(h,/Troféu Eclipse/);assert.match(h,/Vitória contra bot/);assert.match(h,/\+10 PTS/);assert.match(h,/−20 PTS/);});
test('capa e conteúdo definidos no Pegasus',()=>{const h=render({custom:true});assert.match(h,/12345678901234567890123456789012.webp/);assert.match(h,/data-focus="right"/);assert.match(h,/Capa configurada/);});
test('sem jogadores, carregamento e pódio incompleto',()=>{assert.match(render({empty:true}),/Ainda não há duelistas classificados/);assert.match(render({pending:true}),/Sincronizando classificação/);const h=render({single:true});assert.match(h,/ra-podium-placeholder ra-place-2/);assert.match(h,/ra-podium-placeholder ra-place-3/);});
test('temporada encerrada e visitante',()=>{assert.match(render({ended:true}),/Temporada encerrada/);assert.match(render({guest:true}),/Entre para acompanhar sua campanha/);assert.equal(countdown('invalid',0),'Prazo indisponível');assert.equal(countdown('2026-11-01',Date.parse('2026-11-02')),'Prazo encerrado');});
test('ordenação não altera a origem e prioriza colocação oficial',()=>{const reversed=[...players].reverse();assert.equal(orderedRanking(reversed)[0].id,1);assert.equal(reversed[0].id,25);});

test('geral mantém o pódio e pontos acumulados sem misturar premiação ou temporada',()=>{const h=render({general:true});assert.match(h,/value="general" selected=""/);assert.match(h,/O pódio geral/);assert.match(h,/id="ranking-my-rating">760/);assert.match(h,/970 PTS/);assert.match(h,/Pontos acumulados/);assert.doesNotMatch(h,/Premiação da temporada|2\.500|Troféu Eclipse/);});
test('geral mostra posição e protege piso zero fora da tabela',()=>{const h=render({general:true,outsider:true});assert.match(h,/#125/);assert.match(h,/id="ranking-my-rating">0/);assert.doesNotMatch(h,/class="ra-self"/);});

test('zero pontos e emblema de Aprendiz são exibidos',()=>{const h=render({rating:0});assert.match(h,/0 PTS · patente atual/);assert.match(h,/ranking-tier-name">Aprendiz/);assert.match(h,/assets\/ranks\/aprendiz\.webp/);assert.match(h,/Faltam 801 pontos para Duelista/);});
