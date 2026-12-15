import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import TournamentsPage from '../src/features/tournaments/pages/TournamentsPage';
import {TournamentDetailPanel} from '../src/features/tournaments/components/TournamentDetailPanel';
import {TournamentBracketAAA,activeRound,nextMatch,roundTitle} from '../src/features/tournaments/components/TournamentBracketAAA';
import {queryKeys} from '../src/lib/queryClient';
import type {TournamentDetailResponse,TournamentMatch,TournamentDuelProgressPayload} from '../src/features/tournaments/types/tournaments.types';
const event={id:77,title:'Copa da Esfinge',category:'weekly',status:'live',format:'MD1',startsAt:'2026-11-29T20:00:00Z',maxPlayers:8,participants:8,bannerUrl:'/uploads/evento.webp',description:'Duelos clássicos'};
const players=Array.from({length:8},(_,i)=>({id:i+1,username:`Duelista ${i+1}`,avatarUrl:`/uploads/avatar-${i+1}.gif`,seed:i+1,status:'active'}));
const matches:TournamentMatch[]=[...Array.from({length:4},(_,i)=>({id:i+1,round:1,matchNumber:i+1,status:i===0?'active':'completed',player1Id:i*2+1,player2Id:i*2+2,player1:`Duelista ${i*2+1}`,player2:`Duelista ${i*2+2}`,winnerId:i===0?null:i*2+1,winner:i===0?null:`Duelista ${i*2+1}`,duelId:i+10})),{id:5,round:2,matchNumber:1,status:'pending'},{id:6,round:2,matchNumber:2,status:'pending'},{id:7,round:3,matchNumber:1,status:'pending'},{id:8,round:3,matchNumber:1,bracketType:'third_place',status:'pending'}];
const detail:TournamentDetailResponse={tournament:event,participants:players,matches,prizes:[{placement:1,coins:9000,chips:15,diamonds:80,cardName:'Carta do prêmio',trophyImage:'/uploads/tournament-trophies/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png'}],banlist:{custom:true,mode:'unlimited',entries:[]}};
const noop=()=>{};
function renderHub(empty=false){const q=new QueryClient({defaultOptions:{queries:{staleTime:Infinity,retry:false}}});q.setQueryData(queryKeys.tournaments.list,{tournaments:empty?[]:[event]});q.setQueryData(queryKeys.tournaments.hub,{champions:empty?[]:[{userId:1,username:'Campeão Real',titles:4,lastWin:'2026-11-28'}],calendar:[],myMatches:[]});q.setQueryData(queryKeys.tournaments.banners,{banners:{weekly:'/uploads/category.webp'}});q.setQueryData(['home','overview'],{sectionHeroes:[]});try{return renderToStaticMarkup(<QueryClientProvider client={q}><MemoryRouter><TournamentsPage/></MemoryRouter></QueryClientProvider>)}finally{q.clear()}}
function renderDetail(d=detail, chooseDeck=false){return renderToStaticMarkup(<TournamentDetailPanel detail={d} banlistEntries={[]} decks={chooseDeck?[{id:5,name:"Deck",isActive:true,mainCount:40,extraCount:0,sideCount:0}]:[]} selectedDeckId={chooseDeck?"5":""} onSelectDeckId={noop} isLoadingDeckDetail={false} liveProgressByMatch={new Map<number,TournamentDuelProgressPayload>([[1,{tournamentId:77,matchId:1,duelId:10,turn:4,phaseLabel:'Batalha',players:[{id:1,username:'Duelista 1',lifePoints:6000},{id:2,username:'Duelista 2',lifePoints:4000}]}]])} isRegistering={false} isUpdatingDeck={false} isCheckingIn={false} isUnregistering={false} onRegister={noop} onSaveDeck={noop} onCheckIn={noop} onUnregister={noop} onBack={noop} onOpenDecks={noop}/>)}
test('hub preserva categoria, banner, informações do evento, navegação e campeões reais',()=>{const h=renderHub();for(const v of ['Copa da Esfinge','/uploads/evento.webp','Duelos clássicos','8/8 vagas','Acompanhar chave','Semanais','Mensais','Modo Blitz','Especiais','Meus torneios','Histórico','Regulamento','Campeão Real','4 título(s)'])assert.ok(h.includes(v),v)});
test('hub vazio não inventa campeões, torneios ou recompensas',()=>{const h=renderHub(true);assert.match(h,/Nenhum evento disponível/);assert.match(h,/Nenhum campeão registrado/);assert.doesNotMatch(h,/Copa da Esfinge|Campeão Real/)});
test('chaves conectam o próximo confronto oficial e nunca a disputa de terceiro',()=>{assert.equal(nextMatch(matches[0],matches)?.id,5);assert.equal(nextMatch(matches[1],matches)?.id,5);assert.equal(nextMatch(matches[2],matches)?.id,6);assert.equal(nextMatch(matches[5],matches)?.id,7);assert.equal(nextMatch(matches[6],matches),undefined);assert.equal(nextMatch(matches[7],matches),undefined)});
test('rodada ativa considera partidas pendentes, byes e W.O.',()=>{assert.equal(activeRound(matches),1);assert.equal(activeRound(matches.map(m=>m.round===1?{...m,status:'forfeit'}:m)),2);assert.equal(activeRound(matches.map(m=>({...m,status:'completed'}))),3);assert.equal(activeRound([]),0);assert.equal(roundTitle(1,3),'Quartas de final')});
test('chave renderiza conexões e posicionamento correto por número de partida',()=>{const h=renderToStaticMarkup(<TournamentBracketAAA matches={matches} renderMatch={m=><b>Partida {m.id}</b>} champion="A definir" trophy="/assets/trophies/trophy-gold.png" live={true}/>);assert.match(h,/grid-row:1 \/ span 2/);assert.match(h,/grid-row:3 \/ span 2/);assert.match(h,/M0 50 H16 V100 H32/);assert.match(h,/M0 150 H16 V100 H32/);assert.doesNotMatch(h,/>Partida 8</)});
test('detalhe ao vivo usa fotos, sementes, vencedores e LP reais, sem placares MD3 fictícios',()=>{const h=renderDetail();for(const v of ['TORNEIO EM ANDAMENTO','Copa da Esfinge','Quartas de final','Semifinais','Grande final','/uploads/avatar-1.gif','#1','Duelo ao vivo','Turno 4','6.000 LP','4.000 LP','aria-label="Vencedor"','3º lugar','9.000 ouro','80 diamantes','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png','Últimos resultados','Aguardando resultado oficial'])assert.ok(h.includes(v),v);assert.doesNotMatch(h,/MD3|repescagem|Ver transmissão/)});
test('torneio agendado mantém inscrição, atributo e banlist',()=>{const h=renderDetail({...detail,tournament:{...event,status:'scheduled',requiredAttribute:'FIRE'},matches:[],participants:[]});for(const v of ['Inscrições abertas','Atributo obrigatório: Fogo','Banlist','Confirmar inscrição','Chaveamento aguardando sorteio'])assert.ok(h.includes(v),v);assert.doesNotMatch(h,/ta-bracket-flow/)});
test('chave em rodada avançada mantém atalho para confrontos anteriores',()=>{const h=renderDetail({...detail,matches:matches.map(m=>m.round===1?{...m,status:'completed'}:m)});assert.match(h,/Ver todas as rodadas/);assert.doesNotMatch(h,/M0 50 H16 V100 H32.*M0 350 H16 V300 H32/)});
test('torneio encerrado mostra campeão real e não anuncia partidas em curso',()=>{const h=renderDetail({...detail,tournament:{...event,status:'completed'},participants:players.map(p=>p.id===3?{...p,status:'champion'}:p),matches:matches.map(m=>({...m,status:'completed'}))});assert.match(h,/Duelista 3<\/strong><small>Campeão do torneio/);assert.match(h,/Nenhuma partida ao vivo/)});

test('patente exata aparece no detalhe e desabilita inscrição mesmo com deck válido',()=>{
 const restricted={...detail,tournament:{...event,status:'scheduled',requiredPatent:'gold',viewerPatent:'Mestre',patentEligible:false},matches:[],participants:[]};
 const blocked=renderDetail(restricted,true);
 assert.match(blocked,/Patente exigida: Campeão/);assert.match(blocked,/Sua patente: Mestre/);
 assert.match(blocked,/<button[^>]*disabled[^>]*>Confirmar inscrição<\/button>/);
 const eligible=renderDetail({...restricted,tournament:{...restricted.tournament,viewerPatent:'Campeão',patentEligible:true}},true);
 assert.match(eligible,/<button(?![^>]*disabled)[^>]*>Confirmar inscrição<\/button>/);
 const enrolled=renderDetail({...restricted,tournament:{...restricted.tournament,isRegistered:true,myDeckId:5}},true);
 assert.match(enrolled,/Sua inscrição está confirmada/);assert.match(enrolled,/Cancelar inscrição/);
});

 test('taxa paga mostra recurso e quantidade na inscrição e gratuito não solicita pagamento',()=>{
 const free={...detail,tournament:{...event,status:'scheduled'},matches:[],participants:[]};
 assert.match(renderDetail(free,true),/Taxa de inscrição: <strong>Grátis<\/strong>/);
 for(const [currency,label] of [['coins','Ouro'],['diamonds','Diamantes'],['chips','Chips']] as const){
  const paid={...free,tournament:{...free.tournament,entryFee:{currency,amount:250}}};
  const html=renderDetail(paid,true);assert.ok(html.includes(`250 ${label}`));assert.match(html,/Inscrever-se · 250/);
  const enrolled=renderDetail({...paid,tournament:{...paid.tournament,isRegistered:true,myDeckId:5}},true);assert.match(enrolled,/Taxa já paga/);assert.match(enrolled,/Cancelar inscrição/);
 }
});
