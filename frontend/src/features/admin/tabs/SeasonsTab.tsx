import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import {
  fetchAdminSeasons,
  finishAdminSeason,
  startAdminSeason,
  updateSeasonPrizes,
  uploadSeasonTrophy,
  type SeasonPrizeRow,
} from '@/features/admin/services/admin-competitive.service';
import { useAdminStatus } from '@/features/admin/utils/adminFeedback';
import { confirmDialog, promptDialog } from '@/components/shared/dialogs/gameDialog.store';

const BRACKET_CODES = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6-10',
  '11-20',
  '21-50',
  '51-100',
  '101-150',
  '151-200',
];

const DEFAULT_AMOUNTS: Array<[number, number]> = [
  [10000, 100],
  [7000, 70],
  [5000, 50],
  [3500, 35],
  [2500, 25],
  [2000, 20],
  [1500, 15],
  [1000, 10],
  [700, 7],
  [500, 5],
  [300, 3],
];

function createDefaultPrizes(theme: string): SeasonPrizeRow[] {
  return BRACKET_CODES.map((code, i) => ({
    code,
    gold: DEFAULT_AMOUNTS[i][0],
    diamonds: DEFAULT_AMOUNTS[i][1],
    trophyTitle: `Troféu de temporada — ${code}º lugar`,
    trophyImageUrl: `/assets/trophies/season-${theme}.svg`,
  }));
}

function n(v: number | null | undefined): string {
  return Number(v || 0).toLocaleString('pt-BR');
}

export default function SeasonsTab() {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [theme, setTheme] = useState('arcane');
  const [prizes, setPrizes] = useState<SeasonPrizeRow[]>(() => createDefaultPrizes('arcane'));
  const [statusMsg, setStatusMsg, notifyStatus] = useAdminStatus({
    text: 'Consultando temporadas...',
    error: false,
  });

  const query = useQuery({
    queryKey: ['admin', 'seasons'],
    queryFn: fetchAdminSeasons,
  });

  const current = query.data?.current ?? null;

  useEffect(() => {
    if (query.isPending) {
      setStatusMsg({ text: 'Consultando temporadas...', error: false });
      return;
    }
    if (query.isError) {
      setStatusMsg({
        text: query.error instanceof Error ? query.error.message : 'Erro ao consultar temporadas.',
        error: true,
      });
      return;
    }
    if (query.data) {
      if (query.data.current && query.data.prizes?.length === BRACKET_CODES.length) {
        setPrizes(query.data.prizes);
        setTheme(query.data.current.theme || 'arcane');
      }
      setStatusMsg({
        text: query.data.current
          ? 'Temporada ativa. É possível ajustar as premiações antes do encerramento, com confirmação.'
          : 'Pronto para iniciar nova temporada de 30 dias.',
        error: false,
      });
    }
  }, [query.isPending, query.isError, query.error, query.data]);

  const startMutation = useMutation({
    mutationFn: () =>
      startAdminSeason({
        title: title.trim(),
        description: description.trim(),
        theme,
        prizes,
      }),
    onSuccess: async () => {
      notifyStatus({ text: 'Temporada iniciada.', error: false });
      await qc.invalidateQueries({ queryKey: ['admin', 'seasons'] });
    },
    onError: (err) => {
      notifyStatus({
        text: err instanceof ApiError ? err.message : 'Erro ao iniciar temporada.',
        error: true,
      });
    },
  });

  const savePrizesMutation = useMutation({
    mutationFn: () => updateSeasonPrizes(current!.id, { theme: current!.theme, prizes }),
    onSuccess: async () => {
      notifyStatus({ text: 'Premiações atualizadas.', error: false });
      await qc.invalidateQueries({ queryKey: ['admin', 'seasons'] });
    },
    onError: (err) => {
      notifyStatus({
        text: err instanceof ApiError ? err.message : 'Erro ao salvar premiações.',
        error: true,
      });
    },
  });

  const finishMutation = useMutation({
    mutationFn: () => finishAdminSeason(current!.id),
    onSuccess: async (result) => {
      notifyStatus({
        text: `Temporada finalizada: ${n(result.classified)} classificados, ${n(result.awarded)} premiados. Patentes redefinidas.`,
        error: false,
      });
      await qc.invalidateQueries({ queryKey: ['admin', 'seasons'] });
    },
    onError: (err) => {
      notifyStatus({
        text: err instanceof ApiError ? err.message : 'Erro ao encerrar temporada.',
        error: true,
      });
    },
  });

  function updatePrizeRow(index: number, patch: Partial<SeasonPrizeRow>) {
    setPrizes((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  async function handleTrophyUpload(index: number, file: File | undefined) {
    if (!file) return;
    if (
      file.size > 5 * 1024 * 1024 ||
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
    ) {
      notifyStatus({ text: 'Imagem inválida ou maior que 5 MB.', error: true });
      return;
    }
    try {
      const res = await uploadSeasonTrophy(file);
      if (res.imageUrl) {
        updatePrizeRow(index, { trophyImageUrl: res.imageUrl });
        notifyStatus({
          text: 'Arte do troféu enviada. Salve as premiações para utilizá-la.',
          error: false,
        });
      }
    } catch (err) {
      notifyStatus({
        text: err instanceof ApiError ? err.message : 'Falha no upload.',
        error: true,
      });
    }
  }

  async function handleFinishClick() {
    if (!current) return;
    const confirmation = await promptDialog({
      title: 'Encerrar temporada',
      message: `Encerrar ${current.title} imediatamente, distribuir todos os prêmios e zerar a pontuação de TODAS as patentes?`,
      label: 'Digite exatamente: ENCERRAR TEMPORADA',
      requiredText: 'ENCERRAR TEMPORADA',
      confirmLabel: 'Encerrar temporada',
      tone: 'danger',
    });
    if (confirmation !== 'ENCERRAR TEMPORADA') return;
    finishMutation.mutate();
  }

  return (
    <section id="panel-seasons" className="panel active" aria-labelledby="md-seasons-admin-heading">
      <div className="hero compact">
        <span className="eyebrow">PEGASUS · COMPETIÇÃO RANQUEADA</span>
        <h1 id="md-seasons-admin-heading">
          Temporadas <em>temáticas</em>
        </h1>
        <p>
          Cada temporada dura 30 dias. Escolha o tema, configure Ouro, Diamantes e troféus para as
          11 faixas de colocação. O encerramento distribui os prêmios e zera os pontos. Novas temporadas começam em 0 pontos.
        </p>
      </div>

      <div
        id="md-seasons-admin-status"
        className={`global-message${statusMsg.error ? ' error' : ''}`}
        aria-live="polite"
      >
        {statusMsg.text}
      </div>

      <article className="tile md-season-current">
        <div className="tile-head">
          <h2>Temporada atual</h2>
          <button
            type="button"
            id="md-season-admin-refresh"
            className="secondary"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            ↻ Atualizar
          </button>
        </div>

        <div id="md-season-admin-current">
          {current ? (
            <div className="md-season-current-card">
              <h3>{current.title}</h3>
              <p>{current.description}</p>
              <p>Início: {new Date(current.startAt).toLocaleString('pt-BR')}</p>
              <p>Fim previsto: {new Date(current.endAt).toLocaleString('pt-BR')}</p>
              <p>Status: {current.status === 'active' ? 'ATIVA' : 'Encerrada'}</p>
            </div>
          ) : (
            'Nenhuma temporada ativa.'
          )}
        </div>

        <button
          type="button"
          id="md-season-admin-finish"
          className="danger"
          hidden={!current}
          disabled={finishMutation.isPending}
          onClick={handleFinishClick}
        >
          Encerrar e distribuir recompensas
        </button>

        <p className="footnote">
          Encerramento irreversível: exige confirmar o nome da temporada, espera duelos ranqueados
          ativos e registra todos os créditos e resets em uma transação.
        </p>

        <h3>Histórico</h3>
        <div id="md-season-admin-history">
          {!(query.data?.seasons ?? []).length
            ? 'Nenhuma temporada registrada.'
            : (query.data?.seasons ?? []).map((s) => (
                <div key={s.id} className="md-season-history-entry">
                  <strong>{s.title}</strong> · {s.status === 'finished' ? 'Encerrada' : 'Ativa'} ·{' '}
                  {new Date(s.startAt).toLocaleDateString('pt-BR')}
                </div>
              ))}
        </div>
      </article>

      <article className="tile md-season-form-wrap">
        <h2>Iniciar nova temporada</h2>
        <form
          id="md-season-admin-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (current) {
              notifyStatus({
                text: 'Finalize a temporada ativa antes de iniciar outra.',
                error: true,
              });
              return;
            }
            if (
              !await confirmDialog(
                `Iniciar ${title.trim()} por exatamente 30 dias com ${prizes.length} faixas de recompensa?`,
              )
            ) {
              return;
            }
            startMutation.mutate();
          }}
        >
          <div className="md-season-admin-info">
            <label>
              Nome temático{' '}
              <input
                id="md-season-admin-title"
                required
                maxLength={100}
                placeholder="Ex.: Eclipse dos Dragões"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              Tema visual{' '}
              <select
                id="md-season-admin-theme"
                value={theme}
                onChange={(e) => {
                  const next = e.target.value;
                  setTheme(next);
                  setPrizes((prev) =>
                    prev.map((row) => ({
                      ...row,
                      trophyImageUrl: /^\/assets\/trophies\/season-[a-z]+\.svg$/.test(
                        row.trophyImageUrl || '',
                      )
                        ? `/assets/trophies/season-${next}.svg`
                        : row.trophyImageUrl,
                    })),
                  );
                }}
              >
                <option value="arcane">Arcano</option>
                <option value="dragons">Dragões</option>
                <option value="shadow">Sombras</option>
                <option value="light">Luz</option>
                <option value="royal">Realeza</option>
                <option value="storm">Tempestade</option>
              </select>
            </label>
            <label className="md-season-wide">
              Descrição{' '}
              <input
                id="md-season-admin-description"
                maxLength={255}
                placeholder="Ex.: Ascenda pelos céus e conquiste o trono dos dragões"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
          </div>

          <p>
            Prêmios por colocação — cada faixa possui Ouro, Diamantes e um troféu digital exclusivo
            desta temporada. Os valores abaixo são sugestões editáveis antes de iniciar.
          </p>

          <div id="md-season-admin-prizes" className="md-season-admin-prizes">
            {prizes.map((row, idx) => (
              <div key={row.code} className="md-season-admin-prize" data-code={row.code}>
                <strong>
                  Colocação {row.code.includes('-') ? `${row.code}º` : `#${row.code}`}
                </strong>
                <label>
                  Ouro
                  <input
                    data-field="gold"
                    type="number"
                    required
                    min={0}
                    max={10000000}
                    step={1}
                    value={row.gold}
                    onChange={(e) => updatePrizeRow(idx, { gold: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Diamantes
                  <input
                    data-field="diamonds"
                    type="number"
                    required
                    min={0}
                    max={100000}
                    step={1}
                    value={row.diamonds}
                    onChange={(e) => updatePrizeRow(idx, { diamonds: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Nome do troféu
                  <input
                    data-field="trophyTitle"
                    type="text"
                    required
                    maxLength={120}
                    value={row.trophyTitle}
                    onChange={(e) => updatePrizeRow(idx, { trophyTitle: e.target.value })}
                  />
                </label>
                <label>
                  Imagem do troféu
                  <input
                    data-field="trophyImageUrl"
                    type="text"
                    required
                    maxLength={500}
                    value={row.trophyImageUrl}
                    onChange={(e) => updatePrizeRow(idx, { trophyImageUrl: e.target.value })}
                  />
                </label>
                <label>
                  Enviar arte do troféu (PNG/JPG/WEBP até 5 MB)
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleTrophyUpload(idx, e.target.files?.[0])}
                  />
                </label>
              </div>
            ))}
          </div>

          <p className="footnote">
            Nome do troféu e caminho da arte podem ser personalizados por faixa. Use uma imagem já
            enviada em /uploads/ ou um arquivo em /assets/trophies/.
          </p>

          <div className="md-season-form-actions">
            <button
              type="submit"
              className="primary"
              id="md-season-admin-start"
              disabled={Boolean(current) || startMutation.isPending}
            >
              Iniciar temporada de 30 dias
            </button>
            <button
              type="button"
              className="secondary"
              id="md-season-admin-save-prizes"
              hidden={!current}
              disabled={savePrizesMutation.isPending}
              onClick={async () => {
                if (!current) return;
                if (
                  !await confirmDialog(
                    'Alterar as premiações de uma temporada em andamento? As mudanças serão públicas no ranking.',
                  )
                ) {
                  return;
                }
                savePrizesMutation.mutate();
              }}
            >
              Salvar premiações da temporada atual
            </button>
          </div>
        </form>
      </article>
    </section>
  );
}
