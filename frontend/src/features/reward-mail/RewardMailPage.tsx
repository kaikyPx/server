import {useState} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {Mail,Gift,CheckCircle2,RefreshCw,ChevronLeft,ChevronRight} from 'lucide-react';
import {apiClient} from '@/lib/api';
import {queryKeys} from '@/lib/queryClient';
import {useSession} from '@/features/auth/hooks/useSession';
import {GAME_ICONS} from '@/lib/gameIcons';
import {toast} from '@/lib/toast';
import {buildRewardOpening,type RewardOpeningStep} from '@/features/missions/components/reward-opening';
import {RewardOpeningSequence} from '@/features/missions/components/RewardOpeningSequence';
import type {MailPage,Mail as MailItem,ClaimResponse} from './mail.types';
import './reward-mail.css';
const fmt=(n:number)=>n.toLocaleString('pt-BR');
function Attachments({mail}:{mail:MailItem}){
 return <div className="md-mail-attachments">{mail.items.flatMap((item,i)=>{
 const r=item.reward;
 return [...([['coins','Ouro',GAME_ICONS.ouro],['diamonds','Diamantes',GAME_ICONS.diamantes],['chips','Fichas de torneio',GAME_ICONS.chips]] as const).filter(([k])=>Number(r[k])>0).map(([k,label,art])=><div className="md-mail-item" key={`${i}-${k}`}><img src={art} alt=""/><span>{fmt(Number(r[k]))} {label}</span></div>),...item.rewardVisuals.map((v,j)=><div className="md-mail-item" key={`${i}-v${j}`}><img src={v.imageUrl} alt="" loading="lazy"/><span>{v.quantity}× {v.label}</span></div>)];
 })}{mail.pantheonTrophy&&<div className="md-mail-item"><img src={mail.pantheonTrophy.imageUrl} alt=""/><span>{mail.pantheonTrophy.title}</span></div>}{mail.structures.map((s,i)=><div key={`deck-${i}`} className="md-mail-item">{s.cover?<img src={s.cover} alt=""/>:<Gift/>}<span>Deck estrutural: {s.name}</span></div>)}</div>;
}
export default function RewardMailPage(){
 const {data:user}=useSession();const qc=useQueryClient();const [history,setHistory]=useState(false);const [page,setPage]=useState(1);const [steps,setSteps]=useState<RewardOpeningStep[]>([]);const [result,setResult]=useState('');const [error,setError]=useState('');
 const query=useQuery({queryKey:['reward-mail','list',user?.id,history,page],queryFn:()=>apiClient.get<MailPage>(`/api/reward-mail?page=${page}&history=${history?1:0}`,{cache:'no-store'}),enabled:!!user?.id,staleTime:0});
 const claim=useMutation({mutationFn:(id:number)=>apiClient.post<ClaimResponse>(`/api/reward-mail/${id}/claim`),onMutate:()=>{setError('');setResult('');},onSuccess:async res=>{
 setResult(res.results.length||res.decks.length||res.pantheonTrophy?`Recompensas recebidas: ${res.title}${res.decks.length?` — ${res.decks.map(d=>d.name).join(', ')}`:''}`:'Mensagem arquivada.');
 setSteps(res.results.flatMap(r=>buildRewardOpening(r.packPresentation?{...r.packPresentation,slug:r.reward.packSlug,quantity:r.reward.packQuantity}:null,r.packCards,r.randomCardResults)));
 toast({title:res.results.length||res.decks.length||res.pantheonTrophy?'Recompensas resgatadas!':'Mensagem arquivada',variant:'reward'});setPage(1);
 await Promise.all([qc.invalidateQueries({queryKey:['reward-mail']}),qc.invalidateQueries({queryKey:['pantheon']}),qc.invalidateQueries({queryKey:queryKeys.auth.session}),qc.invalidateQueries({queryKey:queryKeys.collection.mine}),qc.invalidateQueries({queryKey:queryKeys.shop.cosmetics}),qc.invalidateQueries({queryKey:queryKeys.decks.mine})]);
 },onError:e=>{setError(e instanceof Error?e.message:'Falha no resgate.');void qc.invalidateQueries({queryKey:['reward-mail']});}});
 return <section className="panel md-mail-page"><header className="md-mail-hero"><Mail size={44}/><div><span className="eyebrow">CORREIO OFICIAL · METADUEL</span><h1>Caixa de Recompensas</h1><p>Mensagens e presentes enviados pela equipe do jogo.</p></div></header><div className="md-mail-tabs"><button type="button" aria-pressed={!history} onClick={()=>{setHistory(false);setPage(1);}}>Recebidos</button><button type="button" aria-pressed={history} onClick={()=>{setHistory(true);setPage(1);}}>Histórico</button><button type="button" onClick={()=>void query.refetch()}><RefreshCw size={16}/> Atualizar</button></div>{result&&<p role="status" className="md-mail-success">{result}</p>}{error&&<p role="alert" className="md-mail-error">{error}</p>}{query.isPending?<p>Carregando correio…</p>:query.isError?<p role="alert">Não foi possível carregar o correio. Tente atualizar.</p>:!query.data?.messages.length?<div className="md-mail-empty"><Mail size={42}/><p>{history?'Nenhuma mensagem arquivada.':'Nenhuma recompensa ou mensagem pendente.'}</p></div>:query.data.messages.map(m=>{const gift=m.items.length>0||m.structures.length>0||!!m.pantheonTrophy;return <article className="md-mail-letter" key={m.id}><header><div><span className="eyebrow">{gift?'RECOMPENSA':'MENSAGEM'} · EQUIPE METADUEL</span><h2>{m.title}</h2></div><small>{new Date(m.createdAt).toLocaleString('pt-BR')}</small></header>{m.message&&<p className="md-mail-message">{m.message}</p>}{gift&&<Attachments mail={m}/>}<footer>{m.claimedAt?<span><CheckCircle2 size={16}/> {gift?'Resgatado':'Arquivada'} em {new Date(m.claimedAt).toLocaleString('pt-BR')}</span>:<button className="primary" disabled={claim.isPending||steps.length>0} onClick={()=>claim.mutate(m.id)}>{gift?<Gift size={17}/>:<Mail size={17}/>} {claim.isPending&&claim.variables===m.id?'Processando…':gift?'Resgatar recompensas':'Marcar como lida'}</button>}</footer></article>;})}<div className="md-mail-pagination"><button disabled={page<=1||query.isFetching} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={16}/> Anterior</button><span>Página {page}</span><button disabled={!query.data?.hasMore||query.isFetching} onClick={()=>setPage(p=>p+1)}>Próxima <ChevronRight size={16}/></button></div><RewardOpeningSequence steps={steps} onAdvance={()=>setSteps(s=>s.slice(1))} source="mail"/></section>;
}
