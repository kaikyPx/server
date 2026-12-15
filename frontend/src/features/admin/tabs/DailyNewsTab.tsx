import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Newspaper, Upload, CalendarDays, Plus } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { usePegasusContext } from '@/features/admin/pages/PegasusPage';
import { type NewsPost, validNewsImage } from '@/features/daily-news/model';
import './daily-news-admin.css';

type Draft = {day:string;slot:number;title:string;imageUrl:string;published:boolean};
type Response = {today:string;maxNews:number;items:NewsPost[]};
const endpoint = '/api/admin/daily-news';
export default function DailyNewsTab() {
  const qc = useQueryClient(); const {setGlobalMessage} = usePegasusContext();
  const [day,setDay] = useState(''); const [slot,setSlot] = useState(1); const [draft,setDraft] = useState<Draft|null>(null);
  const [uploading,setUploading] = useState(false);
  const query = useQuery({queryKey:['admin','daily-news',day],queryFn:()=>apiClient.get<Response>(endpoint+(day?'?day='+encodeURIComponent(day):''),{cache:'no-store'})});
  const actualDay=day||query.data?.today||'';
  const items=query.data?.items??[];
  const selected=items.find(item=>item.slot===slot);
  const value=draft??selected??{day:actualDay,slot,title:'',imageUrl:'',published:false};
  const maxNews=query.data?.maxNews??10;
  const available=Array.from({length:maxNews},(_,i)=>i+1).find(i=>!items.some(item=>item.slot===i));
  const mutation = useMutation({mutationFn:(data:Draft)=>apiClient.put<{item:NewsPost}>(endpoint,data),onSuccess:async()=>{await qc.invalidateQueries({queryKey:['admin','daily-news']});setDraft(null);setGlobalMessage('Notícia salva.');},onError:e=>setGlobalMessage(e.message,true)});
  const disable = useMutation({mutationFn:()=>apiClient.post(endpoint+'/disable',{day:actualDay,slot}),onSuccess:async()=>{await qc.invalidateQueries({queryKey:['admin','daily-news']});setDraft(null);setGlobalMessage('Notícia despublicada.');},onError:e=>setGlobalMessage(e.message,true)});
  const busy=uploading||mutation.isPending||disable.isPending||query.isFetching;
  function allowSwitch(){return !draft||window.confirm('Descartar as alterações não salvas desta notícia?');}
  function chooseDay(next:string){if(next&&allowSwitch()){setDay(next);setSlot(1);setDraft(null);}}
  function chooseSlot(next:number){if(next!==slot&&allowSwitch()){setSlot(next);setDraft(null);}}
  async function upload(file?:File) {
    if (!file || busy) return;
    if (!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024) {setGlobalMessage('Envie PNG, JPEG ou WebP de até 5 MB.',true);return;}
    setUploading(true);
    try { const r=await apiClient.post<{imageUrl:string}>('/api/admin/site-content/upload',file,{headers:{'Content-Type':file.type}});if(!validNewsImage(r.imageUrl))throw new Error('Imagem inválida.');setDraft({...value,imageUrl:r.imageUrl});setGlobalMessage('Imagem enviada. Salve para publicar.'); }
    catch(e){setGlobalMessage(e instanceof Error?e.message:'Falha no envio.',true);}finally{setUploading(false);}
  }
  const canSave=!!query.data&&!busy&&value.day===actualDay&&value.slot===slot&&!!value.title.trim()&&validNewsImage(value.imageUrl);
  return <section className="panel active md-news-admin"><header className="md-news-admin-hero"><Newspaper size={38}/><div><small>PEGASUS · COMUNICAÇÃO OFICIAL</small><h1>Notícias diárias</h1><p>Organize os comunicados da arena por data e posição de exibição.</p></div></header>
    <div className="md-news-admin-date"><CalendarDays size={20}/><label>Data de exibição (Brasília)<input type="date" value={actualDay} disabled={busy} onChange={e=>chooseDay(e.target.value)}/></label><button type="button" disabled={busy||!query.data} onClick={()=>chooseDay(query.data?.today||'')}>Hoje</button></div>
    {query.isPending&&<p role="status">Carregando…</p>}{query.isError&&<p role="alert">{query.error.message} <button onClick={()=>void query.refetch()}>Tentar novamente</button></p>}
    {query.data&&!query.isError&&<><div className="md-news-admin-list"><div className="md-news-admin-list-head"><strong>{items.filter(i=>i.published).length} publicadas · {items.length}/{maxNews} posições</strong><button type="button" disabled={busy||available===undefined} onClick={()=>available!==undefined&&chooseSlot(available)}><Plus size={16}/> Nova notícia</button></div><label>Posição na sequência<select value={slot} disabled={busy} onChange={e=>chooseSlot(Number(e.target.value))}>{Array.from({length:maxNews},(_,i)=>i+1).map(i=>{const item=items.find(p=>p.slot===i);return <option key={i} value={i}>{i} · {item?`${item.title} (${item.published?'Publicada':'Rascunho'})`:'Livre'}</option>;})}</select></label><small>As posições publicadas aparecem em ordem crescente. Use posições livres para novos comunicados.</small></div>
    <form className="md-news-admin-grid" onSubmit={e=>{e.preventDefault();if(canSave)mutation.mutate(value);}}><fieldset disabled={busy}><legend>Publicação {slot}</legend><label>Título da notícia<input maxLength={120} required value={value.title} onChange={e=>setDraft({...value,title:e.target.value})}/></label><label className="md-news-upload"><Upload size={23}/><span>{uploading?'Enviando…':'Selecionar imagem'}</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{void upload(e.target.files?.[0]);e.currentTarget.value='';}}/></label><p>Recomendado: 1600 × 900, WebP até 500 KB. Limite: 5 MB.</p><label className="md-news-publish"><input type="checkbox" checked={value.published} onChange={e=>setDraft({...value,published:e.target.checked})}/> Publicar na data escolhida</label><div className="md-news-admin-actions"><button type="submit" disabled={!canSave}>{mutation.isPending?'Salvando…':value.published?'Salvar e publicar':'Salvar rascunho'}</button><button type="button" disabled={busy||!selected?.published} onClick={()=>{if(allowSwitch())disable.mutate();}}>Despublicar</button></div><small>Quem marcou “Não ver mais hoje” não receberá outras notícias dessa data.</small></fieldset><div className="md-news-admin-preview"><small>PRÉVIA · BOLETIM DIÁRIO · {slot}</small><h2>{value.title||'Título da notícia'}</h2>{validNewsImage(value.imageUrl)?<img src={value.imageUrl} alt="Prévia da notícia"/>:<div className="md-news-empty">Envie a arte do comunicado</div>}<span>{value.published?'Publicação selecionada':'Rascunho'}</span></div></form></>}
    <p>Até {maxNews} notícias por data. Sem publicação ativa, o jogador entra normalmente. Notícias futuras aparecem apenas na data programada.</p>
  </section>;
}
