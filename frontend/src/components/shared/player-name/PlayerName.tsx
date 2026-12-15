import { useEffect } from 'react';
import { create } from 'zustand';
import { apiClient } from '@/lib/api';

// A tag é apresentação, não identidade. IDs são preferidos; nomes legados são fallback.
export function playerKey(name: unknown, userId?: unknown): string | null {
  const id=Number(userId);
  if (typeof name!=='string' || /^IA\s*•/i.test(name) || /^\[[^\]]+\]\s/.test(name)) return null;
  if (Number.isSafeInteger(id) && id>0) return id<1e13 ? `i:${id}` : null;
  return /^(?=[a-z0-9_ ]{2,32}$)[a-z0-9_]+(?: [a-z0-9_]+)*(?![\s\S])/i.test(name) ? `n:${name.toLowerCase()}` : null;
}
export function formatPlayerName(name: string, tag?: string|null) {
  return tag && /^[A-Za-z0-9]{1,6}$/.test(tag) && !/^\[[^\]]+\]\s/.test(name) && !/^IA\s*•/i.test(name) ? `[${tag}] ${name}` : name;
}
const useTags=create<{tags:Record<string,string|null>}>(()=>({tags:{}}));
const refs=new Map<string,number>();
const fetched=new Map<string,number>();
let timer:ReturnType<typeof setTimeout>|undefined;
let interval:ReturnType<typeof setInterval>|undefined;
let busy=false;
let revision=0;
let queued=false;
const REFRESH=15_000;
async function flush(){
 if(busy){queued=true;return;}
 if((typeof document!=='undefined' && document.hidden))return;
 const keys=[...refs.keys()].filter(k=>Date.now()-(fetched.get(k)||0)>=REFRESH);
 if(!keys.length)return;
 busy=true;
 const requestRevision=revision;
 try{
  for(let i=0;i<keys.length;i+=60){
   const batch=keys.slice(i,i+60);
   const response=await apiClient.get<{tags:Record<string,string|null>}>(`/api/cosmetics/clan-tags?keys=${encodeURIComponent(JSON.stringify(batch))}`,{cache:'no-store',silentError:true,skipAuthRedirect:true});
   if(requestRevision!==revision)break;
   const updates:Record<string,string|null>={};
   for(const k of batch){if(!refs.has(k))continue;const tag=response.tags?.[k];updates[k]=typeof tag==='string'&&/^[A-Za-z0-9]{1,6}$/.test(tag)?tag:null;fetched.set(k,Date.now());}
   useTags.setState(s=>({tags:{...s.tags,...updates}}));
  }
 }catch{
  // Não mantém uma associação possivelmente incorreta quando a consulta falha.
  if(requestRevision===revision){const clear=Object.fromEntries(keys.filter(k=>refs.has(k)).map(k=>[k,null]));useTags.setState(s=>({tags:{...s.tags,...clear}}));}
 }finally{busy=false;if(queued){queued=false;schedule();}}
}
function schedule(){if(timer!==undefined)return;timer=setTimeout(()=>{timer=undefined;void flush();},100);}
function invalidate(){revision++;fetched.clear();schedule();}
export function cachedPlayerLabel(name:string,userId?:unknown){const k=playerKey(name,userId);return formatPlayerName(name,k?useTags.getState().tags[k]:null);}
function retain(key:string){
 refs.set(key,(refs.get(key)||0)+1);schedule();
 if(interval===undefined){interval=setInterval(()=>void flush(),5000);if(typeof document!=='undefined'){document.addEventListener('visibilitychange',schedule);window.addEventListener('metaduel:clan-tags-changed',invalidate);}}
 return ()=>{
  const count=(refs.get(key)||1)-1;
  if(count)refs.set(key,count);else {refs.delete(key);fetched.delete(key);useTags.setState(s=>{const tags={...s.tags};delete tags[key];return {tags};});}
  if(!refs.size&&interval!==undefined){clearInterval(interval);interval=undefined;if(typeof document!=='undefined'){document.removeEventListener('visibilitychange',schedule);window.removeEventListener('metaduel:clan-tags-changed',invalidate);}}
 };
}
export function usePlayerLabel(name:string, userId?:unknown){
 const key=playerKey(name,userId);
 const tag=useTags(s=>key?s.tags[key]:null);
 useEffect(()=>key?retain(key):undefined,[key]);
 return formatPlayerName(name,tag);
}
/** Renderiza texto sem wrapper, preservando cor, moldura e layout existentes. */
export function PlayerName({name,userId}:{name:string;userId?:unknown}){
 return <>{usePlayerLabel(name,userId)}</>;
}

/** Formata nomes em mensagens geradas pelo motor, sem substituir palavras de cartas/chat. */
export function formatDuelSystemText(text:string, players:ReadonlyArray<{username:string;label:string}>){
 let result=text;
 for(const {username,label} of [...players].sort((a,b)=>b.username.length-a.username.length)){
  if(!username || username===label)continue;
  for(const prefix of ['', 'Vitória de ', 'Resultado registrado. Pontos de ranking: ']){
   const start=prefix+username;
   const suffix=result.slice(start.length);
   if(result.startsWith(start) && (prefix ? /^[ .:]/.test(suffix) : /^ (declarou:|não respondeu|não concluiu|esgotou o tempo)/.test(suffix))){result=prefix+label+suffix;break;}
  }
  if(result.startsWith('Resultado registrado. Pontos de ranking: ')){
   const start='; '+username+' ';if(result.includes(start))result=result.replace(start,()=>'; '+label+' ');
  }
 }
 return result;
}
