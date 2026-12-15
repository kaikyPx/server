import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import {
  createAdminClanMission,
  fetchAdminClanMissions,
  updateAdminClanMission,
  type AdminClanMission,
} from '@/features/admin/services/admin-content.service';
import { useAdminStatus } from '@/features/admin/utils/adminFeedback';

function fmt(value: number | null | undefined): string {
  return Number(value || 0).toLocaleString('pt-BR');
}

export default function ClanMissionsTab() {
  const qc = useQueryClient();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [missionKey, setMissionKey] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [metric, setMetric] = useState<'ranked_duels' | 'ranked_wins'>('ranked_duels');
  const [target, setTarget] = useState('5');
  const [rewardCoins, setRewardCoins] = useState('500');
  const [sortOrder, setSortOrder] = useState('100');
  const [active, setActive] = useState(true);
  const [statusMsg, setStatusMsg, notifyStatus] = useAdminStatus({
    text: '',
    error: false,
  });

  const query = useQuery({
    queryKey: ['admin', 'clan-missions'],
    queryFn: async () => {
      const res = await fetchAdminClanMissions();
      const count = Array.isArray(res.missions) ? res.missions.length : 0;
      setStatusMsg((prev) =>
        prev.text ? prev : { text: `${count} missão(ões) carregada(s).`, error: false },
      );
      return res;
    },
  });

  function resetForm(msg = '') {
    setSelectedKey(null);
    setMissionKey('');
    setTitle('');
    setDescription('');
    setMetric('ranked_duels');
    setTarget('5');
    setRewardCoins('500');
    setSortOrder('100');
    setActive(true);
    if (msg) notifyStatus({ text: msg, error: false });
  }

  function editMission(m: AdminClanMission) {
    const k = m.key || m.missionKey || '';
    const t = m.title || m.name || '';
    setSelectedKey(k);
    setMissionKey(k);
    setTitle(t);
    setDescription(m.description || '');
    setMetric(m.metric || 'ranked_duels');
    setTarget(String(m.target ?? 5));
    setRewardCoins(String(m.rewardCoins ?? 500));
    setSortOrder(String(m.sortOrder ?? 100));
    setActive((m.active ?? m.isActive) !== false);
    setStatusMsg({
      text: `Editando ${k}. As alterações são aplicadas aos resgates futuros.`,
      error: false,
    });
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const body = {
        key: missionKey.trim(),
        title: title.trim(),
        description: description.trim(),
        metric,
        target: Number(target),
        rewardCoins: Number(rewardCoins),
        sortOrder: Number(sortOrder),
        active,
      };
      if (selectedKey) {
        return updateAdminClanMission(selectedKey, body);
      }
      return createAdminClanMission(body);
    },
    onSuccess: async () => {
      const modifying = Boolean(selectedKey);
      const targetKey = selectedKey || missionKey.trim();
      await qc.invalidateQueries({ queryKey: ['admin', 'clan-missions'] });
      setSelectedKey(targetKey);
      notifyStatus({
        text: modifying ? 'Missão atualizada com sucesso.' : 'Missão criada com sucesso.',
        error: false,
      });
    },
    onError: (err) => {
      notifyStatus({
        text: err instanceof ApiError ? err.message : 'Erro ao salvar missão.',
        error: true,
      });
    },
  });

  const records = query.data?.missions ?? [];

  return (
    <section
      id="panel-clan-missions"
      className="panel active"
      aria-labelledby="md-clan-missions-title"
    >
      <div className="hero compact">
        <span className="eyebrow">PEGASUS · CLÃS E COFRE COLETIVO</span>
        <h1 id="md-clan-missions-title">
          Missões <em>de Clãs</em>
        </h1>
        <p>
          Crie, edite e ative missões semanais para todos os clãs. O progresso vem de duelos
          ranqueados concluídos; recompensas são creditadas diretamente em Ouro no cofre do clã.
        </p>
      </div>

      <div
        id="md-clan-missions-status"
        className={`global-message${statusMsg.error || query.isError ? ' error' : ''}`}
        role="status"
        aria-live="polite"
      >
        {query.isPending
          ? 'Carregando missões de clã…'
          : query.isError
            ? query.error instanceof Error
              ? query.error.message
              : 'Erro ao carregar missões.'
            : statusMsg.text}
      </div>

      <div className="md-clan-missions-grid">
        <article className="tile md-clan-missions-directory">
          <div className="tile-head">
            <div>
              <span className="eyebrow">MISSÕES SEMANAIS</span>
              <h2>Catálogo de missões</h2>
            </div>
            <button
              id="md-clan-missions-refresh"
              type="button"
              className="secondary"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              ↻ Atualizar
            </button>
          </div>

          <div id="md-clan-missions-list" className="md-clan-missions-list">
            {query.isPending ? (
              'Carregando missões de clã…'
            ) : records.length === 0 ? (
              'Nenhuma missão cadastrada.'
            ) : (
              records.map((mission) => {
                const k = mission.key || mission.missionKey || '';
                const t = mission.title || mission.name || '';
                const isMissionActive = (mission.active ?? mission.isActive) !== false;
                return (
                  <div
                    key={k}
                    className={`md-clan-mission-row${isMissionActive ? '' : ' is-inactive'}`}
                  >
                    <div className="md-clan-mission-copy">
                      <strong>{t}</strong>
                      <small>
                        {isMissionActive ? 'Ativa' : 'Desativada'} ·{' '}
                        {mission.metric === 'ranked_duels'
                          ? 'Duelos ranqueados'
                          : 'Vitórias ranqueadas'}{' '}
                        · Meta {fmt(mission.target)}
                      </small>
                      <p>
                        +{fmt(mission.rewardCoins)} Ouro no cofre · {k}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => editMission(mission)}
                    >
                      Editar
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <button
            type="button"
            id="md-clan-missions-new"
            className="secondary md-clan-missions-new"
            onClick={() => resetForm('Configure a nova missão.')}
          >
            + Nova missão
          </button>

          <p className="footnote">
            Desative uma missão para retirá-la do jogo sem apagar os resgates anteriores. Os
            objetivos são compartilhados por todos os integrantes do mesmo clã.
          </p>
        </article>

        <article className="tile md-clan-missions-editor">
          <div className="tile-head">
            <div>
              <span className="eyebrow">EDITOR DE MISSÕES</span>
              <h2 id="md-clan-missions-edit-title">
                {selectedKey ? `Editando: ${title}` : 'Nova missão'}
              </h2>
            </div>
          </div>

          <form
            id="md-clan-missions-form"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              if (!e.currentTarget.reportValidity()) return;
              saveMutation.mutate();
            }}
          >
            <label>
              Identificador estável (não pode ser alterado depois de criar)
              <input
                id="md-clan-missions-key"
                required
                minLength={3}
                maxLength={32}
                pattern="[a-z][a-z0-9_]{2,31}"
                placeholder="ex.: duelo_em_equipe"
                autoComplete="off"
                spellCheck={false}
                disabled={Boolean(selectedKey)}
                value={missionKey}
                onChange={(e) => setMissionKey(e.target.value)}
              />
            </label>
            <label>
              Título{' '}
              <input
                id="md-clan-missions-name"
                required
                maxLength={100}
                placeholder="Ex.: Glória da Aliança"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              Descrição da missão{' '}
              <textarea
                id="md-clan-missions-description"
                required
                maxLength={250}
                rows={3}
                placeholder="Ex.: Conquistem vitórias ranqueadas nesta semana"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <div className="md-clan-missions-fields">
              <label>
                Objetivo{' '}
                <select
                  id="md-clan-missions-metric"
                  value={metric}
                  onChange={(e) => setMetric(e.target.value as 'ranked_duels' | 'ranked_wins')}
                >
                  <option value="ranked_duels">Duelos ranqueados concluídos</option>
                  <option value="ranked_wins">Vitórias ranqueadas</option>
                </select>
              </label>
              <label>
                Meta{' '}
                <input
                  id="md-clan-missions-target"
                  type="number"
                  min={1}
                  max={10000}
                  step={1}
                  required
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                />
              </label>
              <label>
                Recompensa para o cofre (Ouro){' '}
                <input
                  id="md-clan-missions-coins"
                  type="number"
                  min={1}
                  max={1000000}
                  step={1}
                  required
                  value={rewardCoins}
                  onChange={(e) => setRewardCoins(e.target.value)}
                />
              </label>
              <label>
                Ordem de exibição{' '}
                <input
                  id="md-clan-missions-sort"
                  type="number"
                  min={-10000}
                  max={10000}
                  step={1}
                  required
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                />
              </label>
            </div>

            <label className="md-clan-missions-activation">
              <input
                id="md-clan-missions-active"
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
              />{' '}
              Missão ativa para os clãs
            </label>

            <p className="footnote">
              O ciclo é semanal: reinicia na segunda-feira, às 00h (horário de
              Brasília/Fortaleza). Alterações de meta e prêmio valem para resgates futuros,
              inclusive da semana em andamento. Uma missão só pode ser resgatada uma vez por clã a
              cada semana.
            </p>

            <div className="md-clan-missions-actions">
              <button
                type="submit"
                id="md-clan-missions-submit"
                className="primary"
                disabled={saveMutation.isPending}
              >
                {selectedKey ? 'Salvar alterações' : 'Criar missão'}
              </button>
              <button
                type="button"
                className="secondary"
                id="md-clan-missions-cancel"
                onClick={() => resetForm('Formulário limpo.')}
              >
                Limpar formulário
              </button>
            </div>
          </form>
        </article>
      </div>
    </section>
  );
}
