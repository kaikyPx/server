import { useId } from 'react';
import { useCardNames, normalizeCardSearch } from '@/components/shared/card-names/useCardNames';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import {
  fetchAdminRewardsConfig,
  resetLoginCalendarDay,
  saveAdminMission,
  saveLoginCalendarDay,
  type AdminMissionItem,
  type AdminRewardPayload,
} from '@/features/admin/services/admin-content.service';
import { useAdminStatus } from '@/features/admin/utils/adminFeedback';
import { confirmDialog } from '@/components/shared/dialogs/gameDialog.store';

export interface RewardDraftState {
  coins: string;
  diamonds: string;
  chips: string;
  cosmetics: string[];
  cardSearch: string;
  cardCount: string;
  cardRarity: string;
  cardsText: string;
  randomRarity: string;
  randomCount: string;
  randomCardsText: string;
  packSlug: string;
  packQuantity: string;
}

export function emptyRewardDraft(): RewardDraftState {
  return {
    coins: '0',
    diamonds: '0',
    chips: '0',
    cosmetics: [],
    cardSearch: '',
    cardCount: '1',
    cardRarity: 'common',
    cardsText: '',
    randomRarity: 'common',
    randomCount: '1',
    randomCardsText: '',
    packSlug: '',
    packQuantity: '1',
  };
}

export function rewardToDraft(reward?: AdminRewardPayload): RewardDraftState {
  if (!reward) return emptyRewardDraft();
  return {
    coins: String(Number(reward.coins || 0)),
    diamonds: String(Number(reward.diamonds || 0)),
    chips: String(Number(reward.chips || 0)),
    cosmetics: Array.isArray(reward.cosmetics) ? reward.cosmetics : [],
    cardSearch: '',
    cardCount: '1',
    cardRarity: 'common',
    cardsText: (reward.cards || [])
      .map((c) => `${c.cardId}:${c.quantity}:${c.rarity || 'common'}`)
      .join('\n'),
    randomRarity: 'common',
    randomCount: '1',
    randomCardsText: (reward.randomCards || [])
      .map((c) => `${c.rarity}:${c.quantity}`)
      .join('\n'),
    packSlug: reward.packSlug || '',
    packQuantity: String(reward.packQuantity || 1),
  };
}

export function parseRewardDraft(draft: RewardDraftState): AdminRewardPayload {
  const cards = draft.cardsText
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((line) => {
      const match = line.match(
        /^(\d+)\s*:\s*(\d+)\s*:\s*(common|rare|super rare|ultra rare|secret rare)$/i,
      );
      if (!match) throw new Error(`Carta inválida: ${line}. Use ID:quantidade:raridade.`);
      return {
        cardId: Number(match[1]),
        quantity: Number(match[2]),
        rarity: match[3].toLowerCase(),
      };
    });

  const randomCards = draft.randomCardsText
    .split(/\r?\n/)
    .map((v) => v.trim())
    .filter(Boolean)
    .map((line) => {
      const match = line.match(
        /^(common|rare|super rare|ultra rare|secret rare)\s*:\s*(\d+)$/i,
      );
      if (!match) throw new Error(`Sorteio inválido: ${line}. Use raridade:quantidade.`);
      return {
        rarity: match[1].toLowerCase(),
        quantity: Number(match[2]),
      };
    });

  const packSlug = draft.packSlug || null;
  const packQuantity = packSlug ? Number(draft.packQuantity) : 0;

  return {
    coins: Number(draft.coins),
    diamonds: Number(draft.diamonds),
    chips: Number(draft.chips),
    cosmetics: draft.cosmetics,
    cards,
    packSlug,
    packQuantity,
    randomCards,
  };
}

export function rewardPreview(r?: AdminRewardPayload): string {
  if (!r) return 'Sem prêmio';
  const result: string[] = [];
  if (r.coins) result.push(`${r.coins} Ouro`);
  if (r.diamonds) result.push(`${r.diamonds} Diamantes`);
  if (r.chips) result.push(`${r.chips} Chips`);
  if (r.packSlug) result.push(`${Number(r.packQuantity || 1)} Booster(s)`);
  if (r.randomCards?.length) {
    result.push(
      `${r.randomCards.reduce((n, c) => n + Number(c.quantity), 0)} carta(s) sorteada(s)`,
    );
  }
  if (r.cosmetics?.length) result.push(`${r.cosmetics.length} cosmético(s)`);
  if (r.cards?.length) result.push(`${r.cards.length} carta(s)`);
  return result.join(' · ') || 'Sem prêmio';
}

export function RewardFieldset({
  prefix,
  draft,
  setDraft,
  cosmeticsOptions,
  packOptions,
  cardOptions,
  onStatus,
}: {
  prefix: 'md-m' | 'md-l' | 'md-bp';
  draft: RewardDraftState;
  setDraft: React.Dispatch<React.SetStateAction<RewardDraftState>>;
  cosmeticsOptions: Array<{ key: string; name: string; type: string }>;
  packOptions: Array<{ slug: string; name: string }>;
  cardOptions: Array<{ id: number; name: string }>;
  onStatus: (text: string, error?: boolean) => void;
}) {
  const cardNames = useCardNames();
  const suggestionId = useId();
  const normalized = normalizeCardSearch(draft.cardSearch);
  const suggestions = cardOptions.filter(c => cardNames.matches(c, normalized) || String(c.id).includes(normalized)).slice(0,100);
  function handleAddCard() {
    const raw = draft.cardSearch.trim();
    const term = normalizeCardSearch(raw);
    const exact = cardOptions.filter(o => term && (normalizeCardSearch(o.name) === term || normalizeCardSearch(cardNames.name(o)) === term));
    const id = /^\d+$/.test(raw)
      ? Number(raw)
      : exact.length === 1 ? exact[0].id : 0;
    if (!id) {
      onStatus('Selecione o ID de uma carta válida no campo de busca.', true);
      return;
    }
    const line = `${id}:${Number(draft.cardCount) || 1}:${draft.cardRarity}`;
    setDraft((prev) => ({
      ...prev,
      cardsText: `${prev.cardsText.trim() ? `${prev.cardsText.trim()}\n` : ''}${line}`,
      cardSearch: '',
    }));
    onStatus('Carta adicionada à recompensa. Salve para confirmar.', false);
  }

  function handleAddRandom() {
    const rarity = draft.randomRarity;
    const quantity = Number(draft.randomCount);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      onStatus('Escolha entre 1 e 10 cartas dessa raridade.', true);
      return;
    }
    setDraft((prev) => {
      const lines = prev.randomCardsText
        .split(/\r?\n/)
        .map((v) => v.trim())
        .filter(Boolean)
        .filter((v) => v.split(':')[0].toLowerCase().trim() !== rarity);
      lines.push(`${rarity}:${quantity}`);
      return { ...prev, randomCardsText: lines.join('\n') };
    });
    onStatus('Sorteio adicionado. Salve para confirmar.', false);
  }

  return (
    <fieldset>
      <legend>Prêmios do resgate</legend>
      <div className="md-admin-reward-moneys">
        <label>
          Ouro
          <input
            type="number"
            id={`${prefix}-coins`}
            min={0}
            max={5000000}
            value={draft.coins}
            required
            onChange={(e) => setDraft((prev) => ({ ...prev, coins: e.target.value }))}
          />
        </label>
        <label>
          Diamantes
          <input
            type="number"
            id={`${prefix}-diamonds`}
            min={0}
            max={50000}
            value={draft.diamonds}
            required
            onChange={(e) => setDraft((prev) => ({ ...prev, diamonds: e.target.value }))}
          />
        </label>
        <label>
          Chips
          <input
            type="number"
            id={`${prefix}-chips`}
            min={0}
            max={20000}
            value={draft.chips}
            required
            onChange={(e) => setDraft((prev) => ({ ...prev, chips: e.target.value }))}
          />
        </label>
      </div>

      <label>
        Cosméticos (Ctrl para selecionar vários)
        <select
          id={`${prefix}-cosmetics`}
          multiple
          size={5}
          aria-label="Cosméticos da recompensa"
          value={draft.cosmetics}
          onChange={(e) => {
            const selected = Array.from(e.target.selectedOptions).map((o) => o.value);
            setDraft((prev) => ({ ...prev, cosmetics: selected }));
          }}
        >
          {cosmeticsOptions.map((i) => (
            <option key={i.key} value={i.key}>
              {i.name} ({i.type})
            </option>
          ))}
        </select>
      </label>

      <label>
        Localizar carta (nome apresentado nas sugestões)
        <input
          id={`${prefix}-card-id`}
          list={suggestionId}
          placeholder="Digite o nome ou ID da carta"
          value={draft.cardSearch}
          onChange={(e) => setDraft((prev) => ({ ...prev, cardSearch: e.target.value }))}
        />
        <datalist id={suggestionId}>{suggestions.map(c => <option key={c.id} value={String(c.id)} label={`${c.name} · ${cardNames.name(c)}`} />)}</datalist>
      </label>

      <div className="md-admin-card-pick">
        <label>
          Cópias
          <input
            id={`${prefix}-card-count`}
            type="number"
            min={1}
            max={10}
            value={draft.cardCount}
            onChange={(e) => setDraft((prev) => ({ ...prev, cardCount: e.target.value }))}
          />
        </label>
        <label>
          Raridade
          <select
            id={`${prefix}-card-rarity`}
            value={draft.cardRarity}
            onChange={(e) => setDraft((prev) => ({ ...prev, cardRarity: e.target.value }))}
          >
            <option value="common">common</option>
            <option value="rare">rare</option>
            <option value="super rare">super rare</option>
            <option value="ultra rare">ultra rare</option>
            <option value="secret rare">secret rare</option>
          </select>
        </label>
        <button
          type="button"
          className="secondary"
          data-add-card={prefix}
          onClick={handleAddCard}
        >
          + Adicionar
        </button>
      </div>

      <label>
        Cartas escolhidas (uma por linha: ID:quantidade:raridade)
        <textarea
          id={`${prefix}-cards`}
          rows={3}
          placeholder="89631139:1:ultra rare"
          spellCheck={false}
          value={draft.cardsText}
          onChange={(e) => setDraft((prev) => ({ ...prev, cardsText: e.target.value }))}
        />
      </label>
      <small>
        As cartas escolhidas acima são sempre as mesmas. Para sortear cartas automaticamente, use o
        seletor abaixo.
      </small>

      <div className="md-admin-prize-section">
        <strong>Cartas aleatórias por raridade</strong>
        <p>
          O servidor sorteia apenas cartas elegíveis dos boosters ativos, sem incluir cartas
          proibidas.
        </p>
        <div className="md-admin-card-pick">
          <label>
            Raridade
            <select
              id={`${prefix}-random-rarity`}
              value={draft.randomRarity}
              onChange={(e) => setDraft((prev) => ({ ...prev, randomRarity: e.target.value }))}
            >
              <option value="common">Comum</option>
              <option value="rare">Rara</option>
              <option value="super rare">Super Rara</option>
              <option value="ultra rare">Ultra Rara</option>
              <option value="secret rare">Secreta</option>
            </select>
          </label>
          <label>
            Quantidade
            <input
              type="number"
              id={`${prefix}-random-count`}
              min={1}
              max={10}
              value={draft.randomCount}
              onChange={(e) => setDraft((prev) => ({ ...prev, randomCount: e.target.value }))}
            />
          </label>
          <button
            type="button"
            className="secondary"
            data-add-random={prefix}
            onClick={handleAddRandom}
          >
            + Incluir sorteio
          </button>
        </div>
        <label>
          Cartas aleatórias (uma linha por raridade)
          <textarea
            id={`${prefix}-random-cards`}
            rows={3}
            placeholder={'rare:2\nultra rare:1'}
            spellCheck={false}
            value={draft.randomCardsText}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, randomCardsText: e.target.value }))
            }
          />
        </label>
        <small>
          Máximo de 30 cartas por resgate, até 10 por raridade. Cada raridade só pode aparecer uma
          vez.
        </small>
      </div>

      {prefix === 'md-m' ? (
        <div className="md-admin-prize-section">
          <strong>Booster packs</strong>
          <label>
            Pack
            <select
              id="md-m-pack"
              value={draft.packSlug}
              onChange={(e) => setDraft((prev) => ({ ...prev, packSlug: e.target.value }))}
            >
              <option value="">Sem booster</option>
              {packOptions.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Quantidade de boosters
            <input
              id="md-m-pack-quantity"
              type="number"
              min={1}
              max={10}
              value={draft.packQuantity}
              onChange={(e) => setDraft((prev) => ({ ...prev, packQuantity: e.target.value }))}
            />
          </label>
        </div>
      ) : null}
    </fieldset>
  );
}

export default function MissionsTab() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [cadence, setCadence] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [metric, setMetric] = useState('duels');
  const [target, setTarget] = useState('1');
  const [sortOrder, setSortOrder] = useState('100');
  const [active, setActive] = useState(true);
  const [missionReward, setMissionReward] = useState<RewardDraftState>(() => emptyRewardDraft());

  const [loginDay, setLoginDay] = useState(1);
  const [loginReward, setLoginReward] = useState<RewardDraftState>(() => emptyRewardDraft());

  const [statusMsg, setStatusMsg, notifyStatus] = useAdminStatus({
    text: '',
    error: false,
  });

  const query = useQuery({
    queryKey: ['admin', 'rewards-config'],
    queryFn: async () => {
      const data = await fetchAdminRewardsConfig();
      setStatusMsg((prev) =>
        prev.text ? prev : { text: 'Editor de missões e calendário carregado.', error: false },
      );
      return data;
    },
  });

  useEffect(() => {
    const calendar = query.data?.calendar;
    if (!calendar) return;
    const reward = calendar[loginDay - 1] || calendar.find((c) => Number(c.day) === loginDay);
    if (reward) {
      setLoginReward(rewardToDraft(reward));
    }
  }, [loginDay, query.data?.calendar]);

  function setStatus(text: string, error = false) {
    notifyStatus({ text, error });
  }

  function editMission(m: AdminMissionItem) {
    setEditing(m.id);
    setTitle(m.title || '');
    setDescription(m.description || '');
    setCadence(m.cadence || 'daily');
    setMetric(m.metric || 'duels');
    setTarget(String(m.target ?? 1));
    setSortOrder(String(m.sortOrder ?? 100));
    setActive((m.active ?? m.isActive) !== false);
    setMissionReward(rewardToDraft(m.reward));
  }

  function clearMission() {
    setEditing(null);
    setTitle('');
    setDescription('');
    setCadence('daily');
    setMetric('duels');
    setTarget('1');
    setSortOrder('100');
    setActive(true);
    setMissionReward(emptyRewardDraft());
  }

  const missionMutation = useMutation({
    mutationFn: async () => {
      const reward = parseRewardDraft(missionReward);
      const mission = {
        title,
        description,
        cadence,
        metric,
        target: Number(target),
        sortOrder: Number(sortOrder),
        active,
        reward,
      };
      return saveAdminMission(mission, editing ?? undefined);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin', 'rewards-config'] });
      clearMission();
      setStatus('Missão salva com sucesso.', false);
    },
    onError: (err) => {
      setStatus(
        err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Erro.',
        true,
      );
    },
  });

  const loginDayMutation = useMutation({
    mutationFn: async () => {
      const reward = parseRewardDraft(loginReward);
      return saveLoginCalendarDay(loginDay, reward as Record<string, unknown>);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin', 'rewards-config'] });
      setStatus(`Recompensa do dia ${loginDay} salva.`, false);
    },
    onError: (err) => {
      setStatus(
        err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Erro.',
        true,
      );
    },
  });

  const resetDayMutation = useMutation({
    mutationFn: () => resetLoginCalendarDay(loginDay),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin', 'rewards-config'] });
      setStatus('Dia restaurado ao padrão original.', false);
    },
    onError: (err) => {
      setStatus(
        err instanceof ApiError ? err.message : 'Erro ao restaurar dia.',
        true,
      );
    },
  });

  const missions = query.data?.missions ?? [];
  const cosmeticsOptions = query.data?.options?.cosmetics ?? [];
  const packOptions = query.data?.options?.packs ?? [];
  const cardOptions = query.data?.options?.cards ?? [];

  return (
    <section
      id="panel-missions"
      className="panel active"
      aria-labelledby="md-mission-admin-title"
    >
      <div className="hero compact">
        <span className="eyebrow">ECONOMIA · METAS E PRÊMIOS</span>
        <h1 id="md-mission-admin-title">
          Missões &amp; <em>recompensas</em>
        </h1>
        <p>
          Configure metas diárias, semanais, mensais e cada dia do calendário de login. Mudanças não
          anulam resgates anteriores.
        </p>
      </div>

      <div
        id="md-reward-admin-status"
        className={`global-message${statusMsg.error || query.isError ? ' error' : ''}`}
        role="status"
        aria-live="polite"
      >
        {query.isError
          ? query.error instanceof Error
            ? query.error.message
            : 'Erro ao carregar editor.'
          : statusMsg.text}
      </div>

      <div className="md-admin-mission-grid">
        <article className="tile">
          <div className="tile-head">
            <div>
              <span className="eyebrow">MISSÕES</span>
              <h2>Missões cadastradas</h2>
            </div>
            <button id="md-mission-new" className="secondary" type="button" onClick={clearMission}>
              + Criar
            </button>
          </div>
          <div id="md-mission-admin-list" className="md-admin-mission-list">
            {query.isPending ? (
              'Selecione esta seção para carregar.'
            ) : missions.length === 0 ? (
              'Nenhuma missão cadastrada.'
            ) : (
              missions.map((mission) => {
                const isMissionActive = (mission.active ?? mission.isActive) !== false;
                return (
                  <div key={mission.id} className="md-admin-mission-row">
                    <div>
                      <strong>{mission.title}</strong>
                      <small>
                        {mission.cadence} · {mission.metric} × {mission.target} ·{' '}
                        {rewardPreview(mission.reward)} ·{' '}
                        {isMissionActive ? 'Ativa' : 'Desativada'}
                      </small>
                    </div>
                    <button
                      className="secondary"
                      type="button"
                      onClick={() => editMission(mission)}
                    >
                      Editar
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </article>

        <article className="tile">
          <div className="tile-head">
            <div>
              <span className="eyebrow">EDITOR DE MISSÕES</span>
              <h2 id="md-mission-editor-title">
                {editing ? `Editando #${editing}` : 'Nova missão'}
              </h2>
            </div>
          </div>
          <form
            id="md-mission-admin-form"
            className="md-admin-mission-form"
            onSubmit={(e) => {
              e.preventDefault();
              missionMutation.mutate();
            }}
          >
            <label>
              Título
              <input
                id="md-mission-title"
                maxLength={110}
                required
                placeholder="Ex.: Duelista da Semana"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              Descrição
              <input
                id="md-mission-description"
                maxLength={255}
                placeholder="Explique o objetivo"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label>
              Período
              <select
                id="md-mission-cadence"
                value={cadence}
                onChange={(e) => setCadence(e.target.value as 'daily' | 'weekly' | 'monthly')}
              >
                <option value="daily">Diária</option>
                <option value="weekly">Semanal</option>
                <option value="monthly">Mensal</option>
              </select>
            </label>
            <label>
              Objetivo
              <select
                id="md-mission-metric"
                value={metric}
                onChange={(e) => setMetric(e.target.value)}
              >
                <option value="duels">Duelos finalizados</option>
                <option value="wins">Vitórias</option>
                <option value="ranked_duels">Duelos ranqueados</option>
                <option value="ranked_wins">Vitórias ranqueadas</option>
                <option value="boosters">Boosters abertos</option>
                <option value="cards_bought">Cartas avulsas compradas</option>
                <option value="logins">Recompensas de login resgatadas</option>
                <option value="shop_orders">Compras na loja</option>
              </select>
            </label>
            <label>
              Meta necessária
              <input
                id="md-mission-target"
                type="number"
                min={1}
                max={100000}
                required
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
            <label>
              Ordem
              <input
                id="md-mission-sort"
                type="number"
                value={sortOrder}
                min={-10000}
                max={10000}
                onChange={(e) => setSortOrder(e.target.value)}
              />
            </label>
            <label className="md-admin-check">
              <input
                id="md-mission-active"
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
              />{' '}
              Missão disponível
            </label>

            <div id="md-mission-reward-fields" className="md-admin-reward-fields">
              <RewardFieldset
                prefix="md-m"
                draft={missionReward}
                setDraft={setMissionReward}
                cosmeticsOptions={cosmeticsOptions}
                packOptions={packOptions}
                cardOptions={cardOptions}
                onStatus={setStatus}
              />
            </div>

            <div className="md-admin-actions">
              <button
                className="primary"
                type="submit"
                disabled={missionMutation.isPending}
              >
                Salvar missão
              </button>
              <button
                id="md-mission-clear"
                type="button"
                className="secondary"
                onClick={clearMission}
              >
                Limpar
              </button>
            </div>
          </form>
        </article>

        <article className="tile md-admin-login-tile">
          <div className="tile-head">
            <div>
              <span className="eyebrow">CALENDÁRIO DE 30 DIAS</span>
              <h2>Prêmios de login diário</h2>
            </div>
            <button
              id="md-login-reset"
              type="button"
              className="secondary"
              disabled={resetDayMutation.isPending}
              onClick={async () => {
                if (!await confirmDialog(`Restaurar a recompensa original do dia ${loginDay}?`)) return;
                resetDayMutation.mutate();
              }}
            >
              Restaurar dia
            </button>
          </div>
          <form
            id="md-login-admin-form"
            className="md-admin-mission-form"
            onSubmit={(e) => {
              e.preventDefault();
              loginDayMutation.mutate();
            }}
          >
            <label>
              Dia do ciclo
              <select
                id="md-login-day"
                value={String(loginDay)}
                onChange={(e) => setLoginDay(Number(e.target.value))}
              >
                {Array.from({ length: 30 }, (_, n) => n + 1).map((d) => (
                  <option key={d} value={String(d)}>
                    Dia {d}
                  </option>
                ))}
              </select>
            </label>

            <div id="md-login-reward-fields" className="md-admin-reward-fields">
              <RewardFieldset
                prefix="md-l"
                draft={loginReward}
                setDraft={setLoginReward}
                cosmeticsOptions={cosmeticsOptions}
                packOptions={packOptions}
                cardOptions={cardOptions}
                onStatus={setStatus}
              />
            </div>

            <div className="md-admin-prize-section md-admin-login-pack">
              <strong>Booster packs do dia</strong>
              <label>
                Pack selecionado
                <select
                  id="md-login-pack"
                  value={loginReward.packSlug}
                  onChange={(e) =>
                    setLoginReward((prev) => ({ ...prev, packSlug: e.target.value }))
                  }
                >
                  <option value="">Sem booster</option>
                  {packOptions.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Quantidade de boosters
                <input
                  id="md-l-pack-quantity"
                  type="number"
                  min={1}
                  max={10}
                  value={loginReward.packQuantity}
                  onChange={(e) =>
                    setLoginReward((prev) => ({ ...prev, packQuantity: e.target.value }))
                  }
                />
              </label>
            </div>

            <p className="footnote">
              Resgates de dias anteriores não serão alterados. Um booster pode ser combinado com
              outros prêmios, conforme sua configuração.
            </p>
            <div className="md-admin-actions">
              <button
                className="primary"
                type="submit"
                disabled={loginDayMutation.isPending}
              >
                Salvar recompensa do dia
              </button>
            </div>
          </form>
        </article>
      </div>

      <datalist id="md-reward-card-options">
        {cardOptions.map((c) => (
          <option key={c.id} value={String(c.id)} label={c.name} />
        ))}
      </datalist>

      <p className="footnote">
        Cartas: informe uma por linha no formato ID:quantidade:raridade. Raridades: common, rare,
        super rare, ultra rare, secret rare. Apenas cartas habilitadas são concedidas.
      </p>
    </section>
  );
}
