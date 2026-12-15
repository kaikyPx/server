import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api';
import { ActivePass } from '@/features/battle-pass/BattlePassPage';
import type { BattlePass, PassStatus } from '@/features/battle-pass/model';

/** A local snapshot of the editor; never fetches or changes player progression. */
export function makePreviewStatus(pass: BattlePass, visuals: PassStatus['visuals'] = []): PassStatus {
  const starts = Number.isFinite(pass.starts) ? pass.starts : 0;
  const ends = Number.isFinite(pass.ends) ? pass.ends : starts + 30 * 86400;
  const safePass = {...pass, starts, ends, xpPerLevel: Math.max(1, pass.xpPerLevel || 1),
    missions: pass.missions.map(m => ({...m, progress:0, claimed:false, ready:false}))};
  return {pass:safePass, serverNow:starts, level:0, xp:0, premium:false, claims:[], visuals};
}

export function BattlePassPreviewDialog({pass,unapplied,onClose}:{pass:BattlePass;unapplied:boolean;onClose:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  const q = useQuery({queryKey:['admin','battle-pass-preview-visuals',pass.levels],
    queryFn:()=>apiClient.post<{visuals:NonNullable<PassStatus['visuals']>}>('/api/admin/battle-passes/preview',{levels:pass.levels}),
    retry:false, staleTime:0, gcTime:0, refetchOnWindowFocus:false});
  const data = makePreviewStatus(pass,q.data?.visuals);
  return createPortal(<dialog ref={ref} className="md-bp-admin-preview-dialog" aria-labelledby="md-bp-preview-title" onCancel={e=>{e.preventDefault();onClose();}}>
    <header className="md-bp-admin-preview-header"><div><strong id="md-bp-preview-title">Pré-visualização do Passe de Batalha</strong><small>{pass.published?'Passe publicado':'Rascunho atual · não publicado'} · somente leitura</small></div><button type="button" autoFocus onClick={onClose}>Fechar prévia ×</button></header>
    <div className="md-bp-admin-preview-body">
      {unapplied&&<p role="status" className="md-bp-admin-preview-notice">O prêmio em edição ainda não foi aplicado ao nível. A prévia mostra as recompensas já aplicadas ao rascunho. Feche e clique em Aplicar prêmio ao nível para atualizar.</p>}
      {q.isPending&&<p role="status" className="md-bp-admin-preview-notice">Carregando imagens das recompensas…</p>}
      {q.isError&&<p role="alert" className="md-bp-admin-preview-notice">Não foi possível carregar as imagens do catálogo. A trilha continua visível com os dados do rascunho. <button type="button" onClick={()=>void q.refetch()}>Tentar novamente</button></p>}
      <section id="view-passe" className="md-bp"><ActivePass data={data} p={data.pass!} busy={true} preview act={()=>{}}/></section>
    </div>
  </dialog>,document.body);
}
