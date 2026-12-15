import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Newspaper, X, ChevronRight, ChevronLeft } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { DailyRewardModal } from '@/features/missions/components/DailyRewardModal';
import { type NewsOffer, type NewsPost, validNewsImage } from './model';
import './daily-news.css';

export function DailyNewsGate({ enabled }: { enabled: boolean }) {
  const [done, setDone] = useState(false);
  const [posts, setPosts] = useState<NewsPost[]>([]);
  const [index, setIndex] = useState(0);
  const [hideToday, setHideToday] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const closing = useRef(false);
  const post = posts[index];
  useEffect(() => {
    if (!enabled || done) return;
    const controller = new AbortController();
    let active = true;
    const options = { signal: controller.signal, cache: 'no-store' as const, silentError: true, skipAuthRedirect: true };
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    const start = window.setTimeout(async () => {
      try {
        const data = await apiClient.get<NewsOffer>('/api/home/daily-news', options);
        const items = (data.items ?? []).filter(item => item.day === data.day && validNewsImage(item.imageUrl));
        if (active && !controller.signal.aborted) { setPosts(items); setIndex(0); }
      } catch { /* Serviço opcional: nunca bloquear o acesso ao jogo. */ }
      finally { window.clearTimeout(timeout); if (active) setDone(true); }
    }, 0);
    return () => { active = false; window.clearTimeout(start); window.clearTimeout(timeout); controller.abort(); };
  }, [enabled, done]);
  useEffect(() => { if (!enabled) setPosts([]); }, [enabled]);
  async function close() {
    if (closing.current || !post) return;
    if (!hideToday) { setPosts([]); return; }
    closing.current = true; setSaving(true); setError('');
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    try {
      const result = await apiClient.post<{dismissed:boolean}>('/api/home/daily-news/dismiss', { day: post.day }, {signal:controller.signal,silentError:true,skipAuthRedirect:true});
      // A date rollover is not a failure: yesterday's preference cannot hide today's posts.
      if (!result.dismissed) { setPosts([]); return; }
      setPosts([]);
    } catch { setError('Não foi possível salvar a preferência. Tente novamente ou desmarque a caixa para entrar.'); }
    finally { window.clearTimeout(timeout); closing.current = false; setSaving(false); }
  }
  const navigate = (delta:number) => setIndex(i => (i + delta + posts.length) % posts.length);
  return <>
    <DailyRewardModal enabled={enabled && done && !post} />
    <Dialog.Root open={enabled && Boolean(post)} onOpenChange={open => { if (!open) void close(); }}>
      {post && <Dialog.Portal>
        <Dialog.Overlay className="md-news-overlay" />
        <Dialog.Content className="md-news-dialog" onPointerDownOutside={event => event.preventDefault()} onKeyDown={event=>{
          if (saving || posts.length < 2 || event.target instanceof HTMLInputElement) return;
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); navigate(event.key === 'ArrowLeft' ? -1 : 1); }
        }}>
          <header className="md-news-header"><span><Newspaper size={20}/> META DUEL · BOLETIM DIÁRIO</span><Dialog.Close disabled={saving} className="md-news-close" aria-label="Fechar notícias"><X size={22}/></Dialog.Close></header>
          <div className="md-news-heading" aria-live="polite"><Dialog.Title>{post.title}</Dialog.Title><Dialog.Description>Notícias oficiais da arena · {post.day.split('-').reverse().join('/')}</Dialog.Description></div>
          <div className="md-news-art">
            {failedImages.includes(post.revision) ? <div className="md-news-unavailable">Imagem indisponível.</div> : <img key={post.revision} src={post.imageUrl} alt={post.title} decoding="async" onError={()=>setFailedImages(old=>[...old,post.revision])}/>}
            {posts.length > 1 && <><button type="button" disabled={saving} className="md-news-nav md-news-prev" aria-label="Notícia anterior" onClick={()=>navigate(-1)}><ChevronLeft/></button><button type="button" disabled={saving} className="md-news-nav md-news-next" aria-label="Próxima notícia" onClick={()=>navigate(1)}><ChevronRight/></button></>}
          </div>
          {posts.length > 1 && <div className="md-news-pagination" aria-label="Navegação das notícias"><span aria-live="polite">{index+1} de {posts.length}</span>{posts.map((item,i)=><button key={item.slot} type="button" disabled={saving} aria-label={`Notícia ${i+1}`} aria-current={i===index?'true':undefined} onClick={()=>setIndex(i)}/>)}</div>}
          <footer className="md-news-footer"><div className="md-news-preference"><label><input type="checkbox" checked={hideToday} disabled={saving} onChange={e=>{setHideToday(e.target.checked);setError('');}}/> Não ver mais hoje</label>{error&&<small role="alert">{error}</small>}</div><Dialog.Close disabled={saving} className="md-news-continue">{saving?'Salvando…':'Entrar na arena'} <ChevronRight size={18}/></Dialog.Close></footer>
        </Dialog.Content>
      </Dialog.Portal>}
    </Dialog.Root>
  </>;
}
