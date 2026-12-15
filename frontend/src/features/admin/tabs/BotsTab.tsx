import { useCardNames } from '@/components/shared/card-names/useCardNames';
import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api';
import { useAdminStatus } from '@/features/admin/utils/adminFeedback';
import './BotsTab.css';

type Difficulty = 'easy' | 'normal' | 'hard' | 'master';
type Bot = { id: string; name: string; enabled: boolean; difficulty: Difficulty; deckName: string; main: number[]; extra: number[] };
type Config = { revision: number; enabled: boolean; rankedEnabled: boolean; waitSeconds: number; maxMatches: number; bots: Bot[]; storageError?: boolean };
type Payload = { config: Config; cards: Card[]; defaultDeck: {main:number[];extra:number[]}|null };
type Card = { id: number; name: string; type: string; atk: number | null; def: number | null; imageUrl: string | null };
const levels: Record<Difficulty,string> = {easy:'Fácil',normal:'Normal',hard:'Difícil',master:'Mestre'};
const emptyBot = (): Bot => ({id: `bot-${Array.from(crypto.getRandomValues(new Uint8Array(12)), b=>b.toString(16).padStart(2,'0')).join('')}`, name:'Novo duelista', enabled:true, difficulty:'master', deckName:'Controle clássico',main:[],extra:[]});
export default function BotsTab() {
 const cardNames=useCardNames();
 const qc=useQueryClient();
 const q=useQuery({queryKey:['admin','bots'],queryFn:()=>apiClient.get<Payload>('/api/admin/bots')});
 const [draft,setDraft]=useState<Config|null>(null);const [selected,setSelected]=useState('');const [search,setSearch]=useState('');const [zone,setZone]=useState<'main'|'extra'>('main');
 const [status,setStatus,notifyStatus]=useAdminStatus({text:'Configure a IA dos duelos casuais e ranqueados.',error:false});
 const notify=(text:string,error=false)=>{setStatus({text,error});notifyStatus({text,error});};
 const config=draft??q.data?.config;const bot=config?.bots.find(b=>b.id===selected)??config?.bots[0];
 const cards=q.data?.cards;const index=useMemo(()=>new Map((cards??[]).map(c=>[c.id,c])),[cards]);
 const matches=useMemo(()=>{const term=search.trim().toLowerCase();return (cards??[]).filter(c=>!term||cardNames.matches(c,term)||String(c.id)===term).filter(c=>zone==='extra'?/fusion/i.test(c.type):!/fusion/i.test(c.type)).slice(0,40);},[cards,search,zone,cardNames]);
 const save=useMutation({mutationFn:(value:Config)=>apiClient.put<{config:Config}>('/api/admin/bots',value),onSuccess:({config:next})=>{qc.setQueryData(['admin','bots'],(old:Payload|undefined)=>old?{...old,config:next}:old);setDraft(null);notify('Configurações salvas. Valem para novas buscas.');},onError:e=>notify(e.message,true)});
 if(!config)return <section className="panel"><h2>Bots e IA</h2><p>{q.isError?q.error.message:'Carregando configurações e catálogo…'}</p></section>;
 const change=(patch:Partial<Config>)=>setDraft({...config,...patch});
 const changeBot=(patch:Partial<Bot>)=>{if(bot)change({bots:config.bots.map(b=>b.id===bot.id?{...b,...patch}:b)});};
 const add=(id:number)=>{if(!bot)return;const total=[...bot.main,...bot.extra].filter(x=>x===id).length;if(total>=3||bot[zone].length>=(zone==='main'?60:15))return;changeBot({[zone]:[...bot[zone],id]});};
 const remove=(id:number,z:'main'|'extra')=>{if(!bot)return;const list=[...bot[z]];const i=list.indexOf(id);if(i>=0)list.splice(i,1);changeBot({[z]:list});};
 return <section className="bot-admin panel" aria-label="Configuração de bots">
  <header><h2>Bots e IA</h2><p>OCGCore clássico · jogadores reais têm prioridade. Casual sem premiação; ranqueada opcional após 30 s.</p></header>
  {config.storageError&&<p role="alert">Arquivo de configuração inválido. A IA está desativada; salve uma configuração válida para recuperar.</p>}
  <fieldset disabled={save.isPending}><legend>Configuração global</legend><div className="bot-global"><label><input type="checkbox" checked={config.enabled} onChange={e=>change({enabled:e.target.checked})}/> Habilitar IA no jogo</label><label><input type="checkbox" checked={config.rankedEnabled===true} onChange={e=>change({rankedEnabled:e.target.checked})}/> Habilitar bots na ranqueada (30 s)</label><label>Espera (20–180 s)<input type="number" min={20} max={180} value={config.waitSeconds} onChange={e=>change({waitSeconds:Number(e.target.value)})}/></label><label>Duelos IA simultâneos (1–4)<input type="number" min={1} max={4} value={config.maxMatches} onChange={e=>change({maxMatches:Number(e.target.value)})}/></label></div></fieldset>
  <fieldset disabled={save.isPending}><legend>Perfis de duelistas</legend><div className="bot-profiles">{config.bots.map(b=><button type="button" key={b.id} className={b.id===bot?.id?'bot-selected':''} onClick={()=>{setSelected(b.id);setSearch('');}}>{b.name} · {levels[b.difficulty]} · {b.enabled?'Ativo':'Inativo'}</button>)}<button type="button" disabled={config.bots.length>=8} onClick={()=>{const b=emptyBot();change({bots:[...config.bots,b]});setSelected(b.id);}}>+ Novo bot</button></div>
  {bot&&<><div className="bot-global"><label>Nome do duelista<input value={bot.name} maxLength={40} onChange={e=>changeBot({name:e.target.value})}/></label><label>Dificuldade<select value={bot.difficulty} onChange={e=>changeBot({difficulty:e.target.value as Difficulty})}>{Object.entries(levels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label><input type="checkbox" checked={bot.enabled} onChange={e=>changeBot({enabled:e.target.checked})}/> Bot ativo</label><button type="button" disabled={config.bots.length===1} onClick={()=>{change({bots:config.bots.filter(b=>b.id!==bot.id)});setSelected('');}}>Excluir perfil</button></div>
  <label>Nome do deck<input value={bot.deckName} maxLength={80} onChange={e=>changeBot({deckName:e.target.value})}/></label><p>{bot.main.length?`Personalizado · ${bot.main.length}/40–60 Main · ${bot.extra.length}/15 Extra`:'Automático: controle clássico de 40 cartas.'} <button type="button" onClick={()=>changeBot({main:[],extra:[]})}>Restaurar automático</button> <button type="button" disabled={!q.data?.defaultDeck} onClick={()=>{if(q.data?.defaultDeck)changeBot(q.data.defaultDeck);}}>Copiar deck automático para editar</button></p>
  <div className="bot-decks"><div><h3>Catálogo clássico até 2002</h3><label>Buscar por nome ou ID<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Ex.: Dark Hole"/></label><label>Destino<select value={zone} onChange={e=>setZone(e.target.value as 'main'|'extra')}><option value="main">Main Deck</option><option value="extra">Extra Deck</option></select></label><div className="bot-card-list">{matches.map(c=><div key={c.id} className="bot-card">{c.imageUrl&&<img src={c.imageUrl} alt="" loading="lazy"/>}<div>{c.name}<small>{c.id} · {c.type}</small></div><button type="button" onClick={()=>add(c.id)} disabled={[...bot.main,...bot.extra].filter(x=>x===c.id).length>=3||bot[zone].length>=(zone==='main'?60:15)}>+</button></div>)}</div></div>
  <div><h3>Deck selecionado</h3>{(['main','extra'] as const).map(z=><div key={z}><h4>{z==='main'?'Main':'Extra'} · {bot[z].length}</h4>{[...new Set(bot[z])].map(id=><div className="bot-card" key={id}><div>{index.get(id)?.name??`Carta #${id}`}<small>{id} · {bot[z].filter(x=>x===id).length}x</small></div><button type="button" onClick={()=>remove(id,z)}>−</button></div>)}</div>)}</div></div></>}
  </fieldset><p role="status" className={status.error?'bot-error':''}>{status.text}</p><div className="bot-actions"><button type="button" disabled={!draft||save.isPending} onClick={()=>save.mutate(config)}>{save.isPending?'Salvando…':'Salvar configurações'}</button><button type="button" disabled={save.isPending} onClick={()=>{setDraft(null);void q.refetch();}}>Recarregar / descartar</button></div><p>O servidor valida cartas liberadas, zonas e banlist. Alterações não interrompem duelos já preparados ou ativos.</p>
 </section>;
}
