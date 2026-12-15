import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Coins, Gem, CircleDollarSign, UserPlus } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { usePegasusContext } from '@/features/admin/pages/PegasusPage';
import '@/features/reward-mail/reward-mail.css';

type Balances = { coins: number; diamonds: number; chips: number };
type Draft = Record<keyof Balances, string>;
const DEFAULTS: Balances = { coins: 15000, diamonds: 0, chips: 0 };
const MAX = 1000000000;
const KEY = ['admin', 'initial-accounts'] as const;
const fields = [
  { key: 'coins', label: 'Ouro inicial', icon: Coins, color: '#f1ca70' },
  { key: 'diamonds', label: 'Diamantes iniciais', icon: Gem, color: '#70d5ff' },
  { key: 'chips', label: 'Chips iniciais', icon: CircleDollarSign, color: '#caa8ff' },
] as const;
const toDraft = (b: Balances): Draft => ({ coins: String(b.coins), diamonds: String(b.diamonds), chips: String(b.chips) });
const valid = (s: string) => /^\d+$/.test(s) && Number.isSafeInteger(Number(s)) && Number(s) <= MAX;
export default function InitialAccountsTab() {
  const qc = useQueryClient();
  const { setGlobalMessage } = usePegasusContext();
  const q = useQuery({ queryKey: KEY, queryFn: () => apiClient.get<Balances>('/api/admin/initial-accounts', { cache: 'no-store' }) });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [message, setMessage] = useState('');
  const save = useMutation({
    mutationFn: (data: Balances) => apiClient.put<Balances>('/api/admin/initial-accounts', data),
    onSuccess: data => { qc.setQueryData(KEY, data); void qc.invalidateQueries({ queryKey: ['admin', 'launch-reset'] }); setDraft(null); setMessage('Configuração salva. Válida para os próximos cadastros.'); setGlobalMessage('Valores iniciais salvos.'); },
    onError: e => { setMessage(e.message); setGlobalMessage(e.message, true); },
  });
  const value = draft ?? (q.data ? toDraft(q.data) : null);
  const canSave = Boolean(q.data && !q.isError && draft && fields.every(f => valid(draft[f.key])) && !save.isPending);
  return <section id="panel-initial-accounts" className="panel active md-mail-admin">
    <header className="md-mail-hero"><UserPlus size={38}/><div><span className="eyebrow">PEGASUS · ECONOMIA</span><h1>Contas iniciais</h1><p>Configure os recursos entregues no cadastro de um novo duelista.</p></div></header>
    {q.isPending && <p role="status">Carregando configuração…</p>}
    {q.isError && <div role="alert"><p>{q.error.message}</p><button type="button" onClick={() => void q.refetch()}>Tentar novamente</button></div>}
    {value && q.data && !q.isError && <>
      <form onSubmit={e => { e.preventDefault(); if (!canSave) return; save.mutate({ coins: Number(value.coins), diamonds: Number(value.diamonds), chips: Number(value.chips) }); }}>
        <fieldset disabled={save.isPending}><legend>Recursos no cadastro</legend>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,180px),1fr))',gap:12}}>
          {fields.map(f => <label key={f.key} style={{minWidth:0,padding:12,border:'1px solid #715a81',borderRadius:7}}><span style={{display:'flex',alignItems:'center',gap:8,color:f.color}}><f.icon size={22}/>{f.label}</span><input type="number" inputMode="numeric" min={0} max={MAX} step={1} required value={value[f.key]} aria-invalid={!valid(value[f.key])} onChange={e => { setDraft({...value,[f.key]:e.target.value});setMessage(''); }}/><small>Em vigor: {q.data[f.key].toLocaleString('pt-BR')}</small></label>)}
          </div>
          <p>Use zero para não conceder um recurso. Somente valores inteiros de 0 a 1.000.000.000.</p>
          <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="submit" disabled={!canSave} className="md-mail-send">{save.isPending?'Salvando…':'Salvar valores iniciais'}</button><button type="button" disabled={save.isPending} onClick={() => {setDraft(toDraft(DEFAULTS));setMessage('Valores padrão selecionados. Salve para aplicar.');}}>Restaurar padrão</button><button type="button" disabled={save.isPending} onClick={() => {setDraft(null);setMessage('');void q.refetch();}}>Descartar alterações</button></div>
          <p role={save.isError?'alert':'status'}>{message}</p>
        </fieldset>
      </form>
      <fieldset><legend>Regras da conta inicial</legend><p>Os três decks iniciais continuam configuráveis em <b>Decks iniciais</b>. A escolha do deck é feita na página inicial após o cadastro.</p><p>Os pontos seguem a configuração da temporada ativa; novas temporadas e o Reino dos Duelistas começam em zero. Nenhum saldo de conta existente é alterado.</p><p>Se você executar o reset de lançamento futuramente, as contas administrativas preservadas receberão os valores configurados aqui.</p></fieldset>
    </>}
  </section>;
}
