import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Crown, Medal, Pencil, Plus, Trophy, X, RotateCw } from 'lucide-react';
import { apiClient } from '@/lib/api';
import './profile-identity.css';

export type Honor = {id:string;title:string;detail:string;imageUrl:string;source?:string;kind?:string};
type Title = {id:string;title:string;description:string;unlocked:boolean};
type Identity = {featured:Honor[];title:Title|null};
type Inventory = Identity & {items:Honor[];titles:Title[]};
const fallback='/assets/trophies/season-royal.svg';
const sources:Record<string,string>={tournament:'Torneio',season:'Temporada',pantheon:'Reino dos Duelistas',pass:'Passe de Batalha'};
function Artwork({item}:{item:Honor}){return <img src={item.imageUrl||fallback} alt={item.title} loading="lazy" decoding="async" onError={e=>{if(e.currentTarget.getAttribute('src')!==fallback)e.currentTarget.src=fallback;}}/>;}
function Modal({title,onClose,children,kind=''}:{title:string;onClose:()=>void;children:ReactNode;kind?:string}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();},[]);
 return <dialog ref={ref} className={`md-honor-dialog ${kind}`} aria-label={title} onClose={onClose} onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.currentTarget.close();}}}><div className="md-honor-dialog-head"><h2>{title}</h2><button type="button" aria-label="Fechar" onClick={()=>ref.current?.close()}><X size={20}/></button></div>{children}</dialog>;
}
export function HonorArt({item,className='',showName=false}:{item:Honor;className?:string;showName?:boolean}){
 const [open,setOpen]=useState(false);const [spin,setSpin]=useState(true);
 return <><button type="button" className={`md-honor-art ${className}`} aria-label={`Ver detalhes: ${item.title}`} title={item.title} onClick={()=>{setSpin(true);setOpen(true);}}><Artwork item={item}/>{showName&&<span>{item.title}</span>}</button>{open&&<Modal title={item.title} kind="md-honor-preview" onClose={()=>setOpen(false)}><div className="md-honor-stage"><div className={`md-honor-turn ${spin?'is-spinning':''}`}><Artwork item={item}/></div></div><p className="md-honor-detail">{item.source&&sources[item.source]?`${sources[item.source]} · `:''}{item.detail}</p><button className="md-honor-action" type="button" aria-pressed={spin} onClick={()=>setSpin(v=>!v)}><RotateCw size={16}/>{spin?'Pausar rotação':'Girar troféu'}</button></Modal>}</>;
}
function Editor({data,userId,onClose}:{data:Inventory;userId:number;onClose:()=>void}){
 const qc=useQueryClient();const [chosen,setChosen]=useState(()=>data.featured.map(a=>a.id));const [title,setTitle]=useState(data.title?.id??'');const [search,setSearch]=useState('');
 const save=useMutation({mutationFn:()=>apiClient.put<Identity>('/api/profiles/me/identity',{featuredIds:chosen,titleId:title||null}),onSuccess:result=>{qc.setQueryData(['profile-identity',userId],result);void qc.invalidateQueries({queryKey:['profile-identity-inventory',userId]});onClose();}});
 const toggle=(id:string)=>setChosen(old=>old.includes(id)?old.filter(x=>x!==id):old.length<3?[...old,id]:old);
 const term=search.trim().toLocaleLowerCase('pt-BR');const items=data.items.filter(a=>`${a.title} ${a.detail} ${sources[a.source||'']||''}`.toLocaleLowerCase('pt-BR').includes(term));
 return <div className="md-honor-editor"><label className="md-honor-label" htmlFor="md-equipped-title">Título do duelista</label><select id="md-equipped-title" value={title} onChange={e=>setTitle(e.target.value)} disabled={save.isPending}><option value="">Sem título</option>{data.titles.filter(t=>t.unlocked).map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select><details><summary>Como desbloquear títulos ({data.titles.filter(t=>t.unlocked).length}/{data.titles.length})</summary><ul className="md-honor-title-list">{data.titles.map(t=><li key={t.id}><b>{t.unlocked?'✓ ':''}{t.title}</b><span>{t.description}</span></li>)}</ul></details><div className="md-honor-editor-heading"><b>Troféus e medalhas em destaque</b><span>{chosen.length}/3</span></div><p>Selecione até três conquistas. A ordem da seleção será a ordem exibida no perfil.</p><div className="md-honor-selected">{[0,1,2].map(i=>{const a=data.items.find(a=>a.id===chosen[i]);return a?<button key={i} type="button" className="md-honor-choice" disabled={save.isPending} onClick={()=>toggle(a.id)} aria-label={`Retirar ${a.title}`}><Artwork item={a}/><span>{a.title}</span><X size={14}/></button>:<span key={i} className="md-honor-empty"><Plus size={18}/></span>;})}</div><input type="search" aria-label="Buscar conquistas" placeholder="Buscar conquistas…" value={search} onChange={e=>setSearch(e.target.value)}/><div className="md-honor-inventory">{items.map(a=>{const selected=chosen.includes(a.id);return <button className="md-honor-choice" key={a.id} type="button" aria-pressed={selected} disabled={save.isPending||!selected&&chosen.length>=3} onClick={()=>toggle(a.id)}><Artwork item={a}/><span><b>{a.title}</b><small>{a.detail}</small></span>{selected&&<span aria-hidden="true">✓</span>}</button>;})}{!items.length&&<p>Nenhuma conquista encontrada.</p>}</div>{save.isError&&<p role="alert">{save.error instanceof Error?save.error.message:'Não foi possível salvar.'}</p>}<button type="button" className="md-honor-action" disabled={save.isPending} onClick={()=>save.mutate()}>{save.isPending?'Salvando…':'Salvar destaques e título'}</button></div>;
}
function IdentityEditor({userId,onClose}:{userId:number;onClose:()=>void}){
 const q=useQuery({queryKey:['profile-identity-inventory',userId],queryFn:()=>apiClient.get<Inventory>('/api/profiles/me/identity',{cache:'no-store'}),staleTime:0});
 return <Modal title="Personalizar honrarias" onClose={onClose}>{q.isPending?<p>Consultando suas conquistas…</p>:q.isError?<p role="alert">Não foi possível consultar as conquistas. <button type="button" className="md-honor-action" onClick={()=>void q.refetch()}>Tentar novamente</button></p>:<Editor data={q.data} userId={userId} onClose={onClose}/>}</Modal>;
}
export function ProfileIdentity({userId,isOwnProfile}:{userId:number;isOwnProfile:boolean}){
 const [editing,setEditing]=useState(false);
 const q=useQuery({queryKey:['profile-identity',userId],queryFn:()=>apiClient.get<Identity>(`/api/profiles/${userId}/identity`,{cache:'no-store',silentError:true}),enabled:userId>0,staleTime:30_000});
 const data=q.data;
 if(!isOwnProfile&&!data?.title&&!data?.featured.length)return null;
 return <div className="md-profile-honors"><div className="md-honor-title">{data?.title?<><Crown size={17}/><strong>{data.title.title}</strong></>:isOwnProfile?<><Medal size={17}/><span>Sem título equipado</span></>:null}</div><div className="md-honor-featured">{(data?.featured??[]).map(a=><HonorArt key={a.id} item={a} showName/>)}{isOwnProfile&&Array.from({length:3-(data?.featured.length??0)},(_,i)=><span className="md-honor-empty" key={`empty-${i}`} aria-hidden="true"><Trophy size={22}/></span>)}</div>{isOwnProfile&&<button className="md-honor-edit" type="button" onClick={()=>setEditing(true)}><Pencil size={14}/> Personalizar honrarias</button>}{editing&&isOwnProfile&&<IdentityEditor userId={userId} onClose={()=>setEditing(false)}/>}</div>;
}
