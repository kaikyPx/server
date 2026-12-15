import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, Instagram, MessageCircle, Gift } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { useSession } from '@/features/auth/hooks/useSession';

type ReferralSummary = {
  code: string | null; totalReferred: number; diamonds: number; coins: number;
  recent: Array<{id: string; type: 'diamond_purchase' | 'ranked_pvp' | 'ranked_bot'; amount: number; reviewRequired: boolean; createdAt: string}>;
};
const format = (n: number) => n.toLocaleString('pt-BR');
/** Links oficiais ficam na barra do chat, independentemente do canal ativo. */
export function OfficialSocialLinks() {
  return <nav className="mdc-social-top" aria-label="Redes sociais oficiais">
    <a className="mdc-social-link mdc-whatsapp" href="https://chat.whatsapp.com/ChhxNJyKwH6B7y1aNvCn1V?s=cl&amp;p=a&amp;iam=2" target="_blank" rel="noopener noreferrer"><MessageCircle size={30}/><span><strong>WhatsApp</strong><small>Grupo oficial MetaDuel</small></span><ExternalLink size={18}/></a>
    <a className="mdc-social-link mdc-instagram" href="https://www.instagram.com/meta.duel?dmpr=MXg3dmU2OXB5dHF1ZA==" target="_blank" rel="noopener noreferrer"><Instagram size={30}/><span><strong>Instagram</strong><small>@meta.duel</small></span><ExternalLink size={18}/></a>
  </nav>;
}

export default function SocialLinks() {
  const { data: user } = useSession();
  const qc = useQueryClient();
  const key = ['referral-summary', user?.id];
  const query = useQuery({queryKey:key, queryFn:()=>apiClient.get<ReferralSummary>('/api/auth/referrals'), enabled:!!user?.id, refetchInterval:30000});
  const create = useMutation({mutationFn:()=>apiClient.post<{code:string}>('/api/auth/referrals/code', {}),onSuccess:()=>qc.invalidateQueries({queryKey:key})});
  const [copyStatus,setCopyStatus] = useState('');
  const data = query.data;
  const link = data?.code ? `${window.location.origin}/login?ref=${encodeURIComponent(data.code)}` : '';
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopyStatus('Link copiado!'); }
    catch { setCopyStatus('Selecione e copie o link manualmente.'); }
  }
  return <div className="mdc-social-content">
    <section className="mdc-social-panel"><h3><Gift size={22}/> Programa de indicações</h3><p>Compartilhe seu link com novos duelistas. Ganhe 10% dos diamantes comprados e 1% do ouro recebido em partidas ranqueadas pelos seus indicados, sem descontar nada deles.</p>
      {query.isPending ? <p>Carregando suas indicações…</p> : query.isError ? <p role="alert">Não foi possível consultar as indicações. <button className="mdc-btn" onClick={()=>void query.refetch()}>Tentar novamente</button></p> : data ? <>
        {link ? <><label htmlFor="md-referral-link">Seu link de indicação</label><div className="mdc-referral-copy"><input id="md-referral-link" className="mdc-input" readOnly value={link} onFocus={e=>e.target.select()}/><button className="mdc-btn" type="button" onClick={()=>void copy()}><Copy size={17}/> Copiar</button></div><small role="status">{copyStatus}</small></> : <button className="mdc-btn" type="button" disabled={create.isPending} onClick={()=>create.mutate()}>{create.isPending?'Gerando…':'Gerar meu link de indicação'}</button>}
        {create.isError ? <p role="alert">Não foi possível gerar o link. Tente novamente.</p>:null}
        <div className="mdc-referral-stats"><div><small>Jogadores indicados</small><strong>{format(data.totalReferred)}</strong></div><div><small>Diamantes recebidos</small><strong>{format(data.diamonds)}</strong></div><div><small>Ouro recebido</small><strong>{format(data.coins)}</strong></div></div>
        <h4>Últimas recompensas</h4>{data.recent.length ? <ul className="mdc-referral-history">{data.recent.map(r=><li key={r.id}><span>{r.type==='diamond_purchase'?'Compra de diamantes':r.type==='ranked_bot'?'Ranqueada contra bot':'Ranqueada PvP'}<small>{new Date(r.createdAt).toLocaleString('pt-BR')}{r.reviewRequired?' · Em revisão':''}</small></span><strong>+{format(r.amount)} {r.type==='diamond_purchase'?'diamantes':'ouro'}</strong></li>)}</ul> : <p>Nenhuma recompensa registrada ainda.</p>}
      </>:null}
      <small>Válido para novas contas cadastradas pelo link. Créditos inteiros, compras confirmadas e partidas com recompensa efetiva. Estornos ficam sujeitos a revisão. Não há comissões sobre comissões.</small>
    </section>
  </div>;
}
