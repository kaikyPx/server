import { RANK_TIERS } from '@/lib/rankTiers';
import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { ATTRIBUTE_LABELS, attributeLabel } from '@/features/tournaments/utils/attributes';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import {
  cancelAdminTournament,
  createAdminTournament,
  deleteAdminTournament,
  fetchAdminBanlist,
  fetchTournamentAudit,
  fetchTournamentCategoryBanners,
  fetchTournamentDetail,
  fetchTournamentPrizeCards,
  fetchTournamentsList,
  removeTournamentParticipant,
  saveTournamentCategoryBanner,
  setTournamentMatchResult,
  updateAdminTournament,
  updateTournamentBanner,
  updateTournamentTrophies,
  uploadTournamentTrophy,
  type BanlistCardItem,
  type BanlistStatus,
  type TournamentCategory,
} from '@/features/admin/services/admin-competitive.service';
import { fetchAdminRewardsConfig } from '@/features/admin/services/admin-content.service';
import { uploadAdminRawImage } from '@/features/admin/services/admin.service';
import { usePegasusContext } from '@/features/admin/pages/PegasusPage';
import { notifyAdmin } from '@/features/admin/utils/adminFeedback';
import { confirmDialog, promptDialog } from '@/components/shared/dialogs/gameDialog.store';

const TOUR_BAN_LABELS: Record<BanlistStatus, string> = {
  forbidden: 'Proibida (0)',
  limited: 'Limitada (1)',
  'semi-limited': 'Semi-limitada (2)',
  unlimited: 'Livre (3)',
};

const CATEGORY_CARDS: ReadonlyArray<{
  key: TournamentCategory;
  heading: string;
  fallback: string;
  alt: string;
}> = [
  {
    key: 'weekly',
    heading: 'Semanais',
    fallback: '/assets/tournaments/banner-semanal-exemplo-016160.jpg',
    alt: 'Prévia do banner Semanal',
  },
  {
    key: 'monthly',
    heading: 'Mensais',
    fallback: '/assets/section-heroes/central-torneios.webp',
    alt: 'Prévia do banner Mensal',
  },
  {
    key: 'flash',
    heading: 'Modo Blitz',
    fallback: '/assets/section-heroes/central-torneios.webp',
    alt: 'Prévia do banner Modo Blitz',
  },
  {
    key: 'special',
    heading: 'Especiais',
    fallback: '/assets/section-heroes/central-torneios.webp',
    alt: 'Prévia do banner Especial',
  },
];

const FALLBACK_TROPHY: Record<number, string> = {
  1: '/assets/trophies/trophy-gold.png',
  2: '/assets/trophies/trophy-silver.png',
  3: '/assets/trophies/trophy-bronze.png',
};

function localDate(d: Date): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function dateInput(raw?: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? '' : localDate(d);
}

export default function TournamentsTab() {
  const qc = useQueryClient();
  const { setGlobalMessage } = usePegasusContext();

  // --- Section 1: Create new tournament ---
  const [category, setCategory] = useState<TournamentCategory>('weekly');
  const [requiredAttribute, setRequiredAttribute] = useState('');
  const [requiredPatent, setRequiredPatent] = useState('');
  const [editPatent, setEditPatent] = useState('');
  const [feeCurrency, setFeeCurrency] = useState('');
  const [feeAmount, setFeeAmount] = useState('');
  const [editFeeCurrency, setEditFeeCurrency] = useState('');
  const [editFeeAmount, setEditFeeAmount] = useState('');
  const [rulesText, setRulesText] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [startsAt, setStartsAt] = useState(() => localDate(new Date(Date.now() + 3600000)));
  const [maxPlayers, setMaxPlayers] = useState('16');
  const [checkinRequired, setCheckinRequired] = useState(true);

  // Exclusive Banlist Editor
  const [banMode, setBanMode] = useState<'global' | 'unlimited'>('global');
  const [banQueryInput, setBanQueryInput] = useState('');
  const [banAppliedQuery, setBanAppliedQuery] = useState('');
  const [banPage, setBanPage] = useState(1);
  const [banOverrides, setBanOverrides] = useState<
    Record<number, { id: number; name: string; status: BanlistStatus }>
  >({});
  const [cardDraftStatus, setCardDraftStatus] = useState<Record<number, BanlistStatus>>({});

  // Prizes (Gold, Diamonds, Chips, Cosmetics, Trophies, Exclusive Cards)
  const [firstCoins, setFirstCoins] = useState('1000');
  const [firstDiamonds, setFirstDiamonds] = useState('0');
  const [firstChips, setFirstChips] = useState('25');
  const [secondCoins, setSecondCoins] = useState('600');
  const [secondDiamonds, setSecondDiamonds] = useState('0');
  const [secondChips, setSecondChips] = useState('15');
  const [thirdCoins, setThirdCoins] = useState('300');
  const [thirdDiamonds, setThirdDiamonds] = useState('0');
  const [thirdChips, setThirdChips] = useState('10');

  const [firstCosmetic, setFirstCosmetic] = useState('');
  const [secondCosmetic, setSecondCosmetic] = useState('');
  const [thirdCosmetic, setThirdCosmetic] = useState('');

  const [createTrophyFiles, setCreateTrophyFiles] = useState<Record<number, File | null>>({
    1: null,
    2: null,
    3: null,
  });
  const [createTrophyPreviews, setCreateTrophyPreviews] = useState<Record<number, string>>({
    1: FALLBACK_TROPHY[1],
    2: FALLBACK_TROPHY[2],
    3: FALLBACK_TROPHY[3],
  });

  const [firstCardId, setFirstCardId] = useState('');
  const [secondCardId, setSecondCardId] = useState('');
  const [thirdCardId, setThirdCardId] = useState('');
  const [tourResultText, setTourResultText] = useState('');
  const [creating, setCreating] = useState(false);

  // --- Section 2: Category Banners ---
  const [catFiles, setCatFiles] = useState<Record<string, File | null>>({});
  const [catBlobUrls, setCatBlobUrls] = useState<Record<string, string>>({});
  const [catStatus] = useState<{ text: string; error: boolean }>({
    text: 'As quatro categorias podem ter artes diferentes, inclusive sem torneio ativo.',
    error: false,
  });
  const [catBusy, setCatBusy] = useState<Record<string, boolean>>({});

  // --- Section 3: Existing tournament banner ---
  const [existingBannerTourId, setExistingBannerTourId] = useState('');
  const [existingBannerFile, setExistingBannerFile] = useState<File | null>(null);
  const [updatingExistingBanner, setUpdatingExistingBanner] = useState(false);

  // --- Section 4: Circuit Manager (Manage published tournaments) ---
  const [selectedTourId, setSelectedTourId] = useState<number>(0);
  const [tcNotice, setTcNotice] = useState<{ text: string; error: boolean }>({
    text: '',
    error: false,
  });
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState<TournamentCategory>('weekly');
  const [editCapacity, setEditCapacity] = useState('16');
  const [editStart, setEditStart] = useState('');
  const [editCheckin, setEditCheckin] = useState(true);
  const [editDescription, setEditDescription] = useState('');
  const [editRules, setEditRules] = useState('');
  const [editPrizes, setEditPrizes] = useState<
    Array<{
      placement: number;
      coins: number;
      chips: number;
      diamonds: number;
      cardId: number;
      cosmeticKey: string;
    }>
  >([]);
  const [editTrophyFiles, setEditTrophyFiles] = useState<Record<number, File | null>>({});
  const [editTrophyResets, setEditTrophyResets] = useState<Record<number, boolean>>({});
  const [editTrophyPreviews, setEditTrophyPreviews] = useState<Record<number, string>>({});
  const [savingTrophies, setSavingTrophies] = useState(false);
  const [matchWinners, setMatchWinners] = useState<Record<number, number>>({});

  // Queries
  const listQuery = useQuery({
    queryKey: ['admin', 'tournaments'],
    queryFn: fetchTournamentsList,
  });

  const prizeCardsQuery = useQuery({
    queryKey: ['admin', 'tournament-prize-cards'],
    queryFn: fetchTournamentPrizeCards,
  });

  const rewardsConfigQuery = useQuery({
    queryKey: ['admin', 'rewards-config'],
    queryFn: fetchAdminRewardsConfig,
  });

  const tourBanlistQuery = useQuery({
    queryKey: ['admin', 'tour-banlist', banAppliedQuery, banPage],
    queryFn: () => fetchAdminBanlist(banAppliedQuery, banPage),
  });

  const catBannersQuery = useQuery({
    queryKey: ['admin', 'tournament-category-banners'],
    queryFn: fetchTournamentCategoryBanners,
  });

  const detailQuery = useQuery({
    queryKey: ['admin', 'tournament', selectedTourId],
    queryFn: () => fetchTournamentDetail(selectedTourId),
    enabled: selectedTourId > 0,
  });

  const auditQuery = useQuery({
    queryKey: ['admin', 'tournament-audit', selectedTourId],
    queryFn: () => fetchTournamentAudit(selectedTourId),
    enabled: selectedTourId > 0,
  });

  const prizeCards = prizeCardsQuery.data?.cards ?? [];
  const cosmetics = rewardsConfigQuery.data?.options?.cosmetics ?? [];
  const tournaments = listQuery.data?.tournaments ?? [];

  // Initialize default prize card selections once loaded
  useEffect(() => {
    if (prizeCards.length > 0 && !firstCardId && !secondCardId && !thirdCardId) {
      if (prizeCards[0]) setFirstCardId(String(prizeCards[0].id));
      if (prizeCards[1]) setSecondCardId(String(prizeCards[1].id));
      if (prizeCards[2]) setThirdCardId(String(prizeCards[2].id));
    }
  }, [prizeCards, firstCardId, secondCardId, thirdCardId]);

  // Synchronize selected tournament details into edit state
  useEffect(() => {
    const current = detailQuery.data;
    if (!current || !selectedTourId) return;
    const t = current.tournament;
    setEditTitle(t.title || '');
    setEditPatent(t.requiredPatent || '');
    setEditFeeCurrency(t.entryFee?.currency || '');
    setEditFeeAmount(t.entryFee?.amount ? String(t.entryFee.amount) : '');
    setEditCategory((t.category as TournamentCategory) || 'weekly');
    setEditCapacity(String(t.maxPlayers || 16));
    setEditStart(dateInput(t.startsAt));
    setEditCheckin(Boolean(t.checkinRequired));
    setEditDescription(t.description || '');
    setEditRules(t.rulesText || '');

    const nextPrizes = [1, 2, 3].map((place) => {
      const p = current.prizes.find((x) => Number(x.placement) === place);
      return {
        placement: place,
        coins: Number(p?.coins || 0),
        chips: Number(p?.chips || 0),
        diamonds: Number(p?.diamonds || 0),
        cardId: Number(p?.cardId || prizeCards[place - 1]?.id || 0),
        cosmeticKey: p?.cosmeticKey || '',
      };
    });
    setEditPrizes(nextPrizes);

    const previews: Record<number, string> = {};
    for (const place of [1, 2, 3]) {
      const p = current.prizes.find((x) => Number(x.placement) === place);
      previews[place] = p?.trophyImage || FALLBACK_TROPHY[place];
    }
    setEditTrophyPreviews(previews);
    setEditTrophyFiles({});
    setEditTrophyResets({});

    const editable = t.status === 'scheduled';
    setTcNotice({
      text: `Torneio #${t.id} · ${t.status} · ${current.participants.length} participantes. ${
        editable ? 'Alterações permitidas antes do início.' : 'Edição bloqueada após o início.'
      }`,
      error: false,
    });
  }, [detailQuery.data, selectedTourId, prizeCards]);

  // Handle create trophy preview
  function handleCreateTrophyChange(place: 1 | 2 | 3, file: File | undefined) {
    if (
      file &&
      (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
        !file.size ||
        file.size > 5 * 1024 * 1024)
    ) {
      setGlobalMessage('Troféu inválido: use PNG, JPG ou WebP com até 5 MB.', true);
      return;
    }
    setCreateTrophyFiles((prev) => ({ ...prev, [place]: file || null }));
    setCreateTrophyPreviews((prev) => {
      if (prev[place]?.startsWith('blob:')) URL.revokeObjectURL(prev[place]);
      return {
        ...prev,
        [place]: file ? URL.createObjectURL(file) : FALLBACK_TROPHY[place],
      };
    });
  }

  // Handle tournament creation submit
  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const starts = new Date(startsAt);
    const ids = [Number(firstCardId), Number(secondCardId), Number(thirdCardId)];
    if (new Set(ids).size !== 3 || ids.some((id) => !id)) {
      setGlobalMessage('Selecione três cartas de prêmio diferentes.', true);
      return;
    }
    if (!Number.isFinite(starts.getTime()) || starts.getTime() < Date.now() + 300000) {
      setGlobalMessage('Escolha início com pelo menos 5 minutos de antecedência.', true);
      return;
    }
    setCreating(true);
    try {
      let bannerUrl: string | null = null;
      if (bannerFile) {
        if (
          !['image/png', 'image/jpeg', 'image/webp'].includes(bannerFile.type) ||
          bannerFile.size > 5 * 1024 * 1024
        ) {
          throw new Error('Banner inválido: use PNG, JPG ou WebP com até 5 MB.');
        }
        const uploaded = await uploadAdminRawImage<{ bannerUrl: string }>(
          '/api/admin/tournaments/banner-upload',
          bannerFile,
        );
        bannerUrl = uploaded.bannerUrl ?? null;
      }

      const trophies: Record<number, string | null> = { 1: null, 2: null, 3: null };
      for (const place of [1, 2, 3] as const) {
        const f = createTrophyFiles[place];
        if (f) {
          const up = await uploadTournamentTrophy(f);
          trophies[place] = up.imageUrl ?? null;
        }
      }

      const data = await createAdminTournament({
        title: title.trim(),
        description: description.trim(),
        category,
        requiredAttribute: category === 'special' ? requiredAttribute || null : null,
        requiredPatent: requiredPatent || null,
        entryFee: feeCurrency ? { currency: feeCurrency, amount: Number(feeAmount) } : null,
        rulesText: rulesText.trim(),
        bannerUrl,
        startsAt: starts.toISOString(),
        maxPlayers: Number(maxPlayers),
        checkinRequired,
        prizes: [
          {
            placement: 1,
            coins: Number(firstCoins),
            chips: Number(firstChips),
            diamonds: Number(firstDiamonds),
            cosmeticKey: firstCosmetic || null,
            trophyImageUrl: trophies[1],
          },
          {
            placement: 2,
            coins: Number(secondCoins),
            chips: Number(secondChips),
            diamonds: Number(secondDiamonds),
            cosmeticKey: secondCosmetic || null,
            trophyImageUrl: trophies[2],
          },
          {
            placement: 3,
            coins: Number(thirdCoins),
            chips: Number(thirdChips),
            diamonds: Number(thirdDiamonds),
            cosmeticKey: thirdCosmetic || null,
            trophyImageUrl: trophies[3],
          },
        ],
        firstPlaceCardId: ids[0],
        secondPlaceCardId: ids[1],
        thirdPlaceCardId: ids[2],
        banlist: {
          mode: banMode,
          overrides: Object.values(banOverrides).map((x) => ({
            cardId: x.id,
            status: x.status,
          })),
        },
      });

      setTourResultText(`${data.message || 'Torneio criado.'} ID #${data.tournamentId}`);
      await qc.invalidateQueries({ queryKey: ['admin', 'tournaments'] });
      setTitle('');
      setDescription('');
      setRulesText('');
      setRequiredAttribute('');
      setRequiredPatent('');
      setFeeCurrency('');
      setFeeAmount('');
      setBannerFile(null);
      setCheckinRequired(true);
      setBanOverrides({});
      setStartsAt(localDate(new Date(Date.now() + 3600000)));
      setCreateTrophyFiles({ 1: null, 2: null, 3: null });
      setCreateTrophyPreviews({
        1: FALLBACK_TROPHY[1],
        2: FALLBACK_TROPHY[2],
        3: FALLBACK_TROPHY[3],
      });
      setGlobalMessage('Torneio publicado com a banlist exclusiva.', false);
    } catch (err) {
      setTourResultText('Falha ao criar torneio.');
      setGlobalMessage(
        err instanceof Error ? err.message : 'Falha ao criar torneio.',
        true,
      );
    } finally {
      setCreating(false);
    }
  }

  // Category banner handlers
  function handleCategoryFileSelect(cat: TournamentCategory, file: File | undefined) {
    if (catBlobUrls[cat]) URL.revokeObjectURL(catBlobUrls[cat]);
    if (!file) {
      setCatFiles((prev) => ({ ...prev, [cat]: null }));
      setCatBlobUrls((prev) => {
        const next = { ...prev };
        delete next[cat];
        return next;
      });
      return;
    }
    if (
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
      !file.size ||
      file.size > 5 * 1024 * 1024
    ) {
      notifyAdmin({
        text: 'Imagem inválida. Utilize PNG/JPG/WebP de até 5 MB.',
        error: true,
      });
      return;
    }
    const blob = URL.createObjectURL(file);
    setCatFiles((prev) => ({ ...prev, [cat]: file }));
    setCatBlobUrls((prev) => ({ ...prev, [cat]: blob }));
  }

  async function handleCategoryBannerSave(cat: TournamentCategory, heading: string) {
    const file = catFiles[cat];
    if (!file) {
      notifyAdmin({
        text: 'Envie uma imagem PNG, JPG ou WebP de até 5 MB.',
        error: true,
      });
      return;
    }
    setCatBusy((prev) => ({ ...prev, [cat]: true }));
    try {
      const up = await uploadAdminRawImage<{ bannerUrl: string }>(
        '/api/admin/tournaments/banner-upload',
        file,
      );
      if (up.bannerUrl) {
        await saveTournamentCategoryBanner(cat, up.bannerUrl);
        await qc.invalidateQueries({ queryKey: ['admin', 'tournament-category-banners'] });
        if (catBlobUrls[cat]) URL.revokeObjectURL(catBlobUrls[cat]);
        setCatFiles((prev) => ({ ...prev, [cat]: null }));
        setCatBlobUrls((prev) => {
          const next = { ...prev };
          delete next[cat];
          return next;
        });
        notifyAdmin({ text: `Banner de ${heading} atualizado!`, error: false });
      }
    } catch (err) {
      notifyAdmin({
        text: err instanceof Error ? err.message : 'Erro ao atualizar banner.',
        error: true,
      });
    } finally {
      setCatBusy((prev) => ({ ...prev, [cat]: false }));
    }
  }

  async function handleCategoryBannerReset(cat: TournamentCategory, heading: string) {
    setCatBusy((prev) => ({ ...prev, [cat]: true }));
    try {
      await saveTournamentCategoryBanner(cat, null);
      await qc.invalidateQueries({ queryKey: ['admin', 'tournament-category-banners'] });
      if (catBlobUrls[cat]) URL.revokeObjectURL(catBlobUrls[cat]);
      setCatFiles((prev) => ({ ...prev, [cat]: null }));
      setCatBlobUrls((prev) => {
        const next = { ...prev };
        delete next[cat];
        return next;
      });
      notifyAdmin({ text: `Imagem padrão restaurada em ${heading}.`, error: false });
    } catch (err) {
      notifyAdmin({
        text: err instanceof Error ? err.message : 'Erro ao restaurar padrão.',
        error: true,
      });
    } finally {
      setCatBusy((prev) => ({ ...prev, [cat]: false }));
    }
  }

  // Existing tournament banner handler
  async function handleExistingBannerSubmit(e: React.FormEvent) {
    e.preventDefault();
    const id = Number(existingBannerTourId);
    if (!Number.isSafeInteger(id) || id <= 0) {
      setGlobalMessage('Selecione o torneio.', true);
      return;
    }
    if (!existingBannerFile) {
      setGlobalMessage('Banner inválido: use PNG, JPG ou WebP com até 5 MB.', true);
      return;
    }
    setUpdatingExistingBanner(true);
    try {
      const up = await uploadAdminRawImage<{ bannerUrl: string }>(
        '/api/admin/tournaments/banner-upload',
        existingBannerFile,
      );
      if (up.bannerUrl) {
        await updateTournamentBanner(id, up.bannerUrl);
        setExistingBannerFile(null);
        setGlobalMessage(`Banner do torneio #${id} atualizado.`, false);
        await qc.invalidateQueries({ queryKey: ['admin', 'tournaments'] });
      }
    } catch (err) {
      setGlobalMessage(
        err instanceof Error ? err.message : 'Erro ao atualizar banner.',
        true,
      );
    } finally {
      setUpdatingExistingBanner(false);
    }
  }

  // Circuit Manager Mutations
  const editTourMutation = useMutation({
    mutationFn: async () => {
      const start = new Date(editStart);
      if (!Number.isFinite(start.getTime())) throw new Error('Data inválida.');
      if (editPrizes.some((p) => !p.cardId)) {
        throw new Error('Cada colocação precisa de uma carta válida.');
      }
      return updateAdminTournament(selectedTourId, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        rulesText: editRules.trim(),
        category: editCategory,
        requiredPatent: editPatent || null,
        entryFee: editFeeCurrency ? { currency: editFeeCurrency, amount: Number(editFeeAmount) } : null,
        startsAt: start.toISOString(),
        maxPlayers: Number(editCapacity),
        checkinRequired: editCheckin,
        prizes: editPrizes,
      });
    },
    onSuccess: async () => {
      notifyAdmin({ text: `Torneio #${selectedTourId} atualizado.`, error: false });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin', 'tournament', selectedTourId] }),
        qc.invalidateQueries({ queryKey: ['admin', 'tournament-audit', selectedTourId] }),
        qc.invalidateQueries({ queryKey: ['admin', 'tournaments'] }),
      ]);
    },
    onError: (err) => {
      notifyAdmin({
        text: err instanceof Error ? err.message : 'Erro ao atualizar torneio.',
        error: true,
      });
    },
  });

  async function handleSaveExistingTrophies(e: React.FormEvent) {
    e.preventDefault();
    if (!detailQuery.data || !selectedTourId) return;
    setSavingTrophies(true);
    try {
      const images: Array<{ placement: number; imageUrl: string | null }> = [];
      for (const placement of [1, 2, 3]) {
        const reset = Boolean(editTrophyResets[placement]);
        const file = editTrophyFiles[placement];
        const existing = detailQuery.data.prizes.find((p) => Number(p.placement) === placement);
        let imageUrl: string | null = null;
        if (reset) {
          imageUrl = null;
        } else if (file) {
          const up = await uploadTournamentTrophy(file);
          imageUrl = up.imageUrl ?? null;
        } else {
          imageUrl = existing?.trophyImageCustom ? (existing.trophyImage ?? null) : null;
        }
        images.push({ placement, imageUrl });
      }
      await updateTournamentTrophies(selectedTourId, images);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin', 'tournament', selectedTourId] }),
        qc.invalidateQueries({ queryKey: ['admin', 'tournament-audit', selectedTourId] }),
      ]);
      notifyAdmin({ text: `Troféus do torneio #${selectedTourId} atualizados.`, error: false });
    } catch (err) {
      notifyAdmin({
        text: err instanceof ApiError ? err.message : 'Erro ao salvar troféus.',
        error: true,
      });
    } finally {
      setSavingTrophies(false);
    }
  }

  const tourBanTotal = tourBanlistQuery.data?.total ?? 0;
  const tourBanCards = tourBanlistQuery.data?.cards ?? [];
  const tourBanTotalPages = Math.max(1, Math.ceil(tourBanTotal / 30));
  const overrideList = Object.values(banOverrides);

  const currentDetail = detailQuery.data;
  const editable = currentDetail?.tournament?.status === 'scheduled';
  const canCancel = ['scheduled', 'live'].includes(currentDetail?.tournament?.status || '');
  const canDelete =
    ['scheduled', 'cancelled'].includes(currentDetail?.tournament?.status || '') &&
    (currentDetail?.participants?.length ?? 0) === 0 &&
    (currentDetail?.matches?.length ?? 0) === 0;

  return (
    <section id="panel-tournaments" className="panel active" aria-labelledby="tournaments-title">
      <div className="hero compact">
        <span className="eyebrow">CIRCUITO COMPETITIVO</span>
        <h1 id="tournaments-title">
          Organizar <em>torneios.</em>
        </h1>
        <p>
          Somente administradores podem criar torneios. Jogadores continuam podendo se inscrever
          nos eventos publicados, gratuitamente ou mediante a taxa configurada.
        </p>
      </div>

      {/* BLOCO 1: NOVO EVENTO */}
      <div className="tile form-tile">
        <div className="tile-head">
          <div>
            <span className="eyebrow">NOVO EVENTO</span>
            <h2>Configuração do campeonato</h2>
          </div>
          <span className="outline-label">MD1</span>
        </div>

        <form id="tournament-form" className="tournament-form" onSubmit={handleCreateSubmit}>
          <label>
            Categoria
            <select
              id="tour-category"
              required
              value={category}
              onChange={(e) => { setCategory(e.target.value as TournamentCategory); setRequiredAttribute(''); }}
            >
              <option value="weekly">Semanal</option>
              <option value="monthly">Mensal</option>
              <option value="flash">Modo Blitz</option>
              <option value="special">Especial</option>
            </select>
          </label>
          {category === 'special' && <label className="full">
            Modalidade especial
            <select id="tour-required-attribute" value={requiredAttribute} onChange={(e) => setRequiredAttribute(e.target.value)}>
              <option value="">Normal · sem restrição de atributo</option>
              {Object.entries(ATTRIBUTE_LABELS).map(([key, label]) => <option key={key} value={key}>Torneio de atributo · {label}</option>)}
            </select>
            <small>Todos os monstros do Main, Extra e Side Deck devem ter o atributo selecionado. Magias e armadilhas seguem a banlist. A regra é fixada ao publicar.</small>
          </label>}
          <label>
            Patente exigida
            <select id="tour-required-patent" value={requiredPatent} onChange={(e) => setRequiredPatent(e.target.value)}>
              <option value="">Todas as patentes</option>
              {RANK_TIERS.map(tier => <option key={tier.color} value={tier.color}>Somente {tier.name}</option>)}
            </select>
            <small>Patente exata do ranking convencional, conferida na inscrição.</small>
          </label>
          <label>
            Taxa de inscrição
            <select id="tour-fee-currency"  value={feeCurrency} onChange={(e) => { setFeeCurrency(e.target.value); if (!e.target.value) setFeeAmount(''); }}>
              <option value="">Grátis</option><option value="coins">Ouro</option><option value="diamonds">Diamantes</option><option value="chips">Chips</option>
            </select>
            <small>Sem recurso selecionado, a inscrição é gratuita.</small>
          </label>
          {feeCurrency && <label>
            Valor da taxa
            <input id="tour-fee-amount" type="number" min="1" max="1000000000" step="1" required  value={feeAmount} onChange={e => setFeeAmount(e.target.value)} />
          </label>}
          <label>
            Formato
            <select disabled aria-label="Formato disponível">
              <option>MD1 · Eliminação simples</option>
            </select>
          </label>
          <label className="full">
            Regulamento específico
            <textarea
              id="tour-rules"
              rows={4}
              maxLength={6000}
              placeholder="Regras de participação, banlist, conduta, W.O. e critérios adicionais"
              value={rulesText}
              onChange={(e) => setRulesText(e.target.value)}
            />
          </label>
          <label className="full">
            Nome do torneio
            <input
              id="tour-title"
              minLength={4}
              maxLength={100}
              required
              placeholder={
                {
                  weekly: 'Ex.: Torneio Semanal',
                  monthly: 'Ex.: Grande Torneio Mensal',
                  flash: 'Ex.: Modo Blitz MD1',
                  special: 'Ex.: One Champions',
                }[category] || 'Ex.: Copa dos Faraós — Temporada 1'
              }
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="full">
            Descrição
            <input
              id="tour-description"
              maxLength={500}
              placeholder="Regras e informações do evento"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label className="full">
            Banner da Agenda da Arena (PNG/JPG/WebP, até 5 MB)
            <input
              type="file"
              id="tour-banner-file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => setBannerFile(e.target.files?.[0] || null)}
            />
            <small>Imagem horizontal recomendada, por exemplo 1200 × 600 pixels.</small>
          </label>
          <label>
            Data e hora de início
            <input
              id="tour-start"
              type="datetime-local"
              required
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
          </label>
          <label>
            Vagas
            <select
              id="tour-capacity"
              value={maxPlayers}
              onChange={(e) => setMaxPlayers(e.target.value)}
            >
              <option value="4">4</option>
              <option value="8">8</option>
              <option value="16">16</option>
              <option value="32">32</option>
              <option value="64">64</option>
            </select>
          </label>
          <label className="full md-tour-checkin">
            <input
              id="tour-checkin-required"
              type="checkbox"
              checked={checkinRequired}
              onChange={(e) => setCheckinRequired(e.target.checked)}
            />
            <span>
              Exigir check-in antes do torneio
              <small>
                Abre 30 minutos antes do início. Somente jogadores confirmados entram no sorteio da
                chave. Torneios já publicados permanecem com as regras anteriores.
              </small>
            </span>
          </label>

          <div className="full divider-title">BANLIST EXCLUSIVA DO TORNEIO</div>
          <p className="full footnote">
            Defina a lista específica deste campeonato. As regras ficam congeladas quando o torneio
            for publicado: alterações futuras na banlist global não afetarão o evento. A banlist não
            altera boosters ou duelos comuns.
          </p>
          <label className="full">
            Lista inicial
            <select
              id="tour-ban-mode"
              value={banMode}
              onChange={(e) => setBanMode(e.target.value as 'global' | 'unlimited')}
            >
              <option value="global">Copiar a banlist global atual</option>
              <option value="unlimited">Começar com todas Livres (exceto Imperial Order)</option>
            </select>
          </label>

          <div className="full tournament-ban-editor">
            <div className="toolbar">
              <label className="grow">
                Buscar carta para restringir
                <input
                  id="tour-ban-query"
                  type="search"
                  maxLength={100}
                  placeholder="Nome ou ID da carta"
                  value={banQueryInput}
                  onChange={(e) => setBanQueryInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      setBanPage(1);
                      setBanAppliedQuery(banQueryInput.trim());
                    }
                  }}
                />
              </label>
              <button
                type="button"
                className="secondary"
                id="tour-ban-search"
                onClick={() => {
                  setBanPage(1);
                  setBanAppliedQuery(banQueryInput.trim());
                }}
              >
                Buscar
              </button>
            </div>

            <div id="tour-ban-cards" className="ban-grid" aria-live="polite">
              {tourBanlistQuery.isPending ? (
                'Carregando cartas…'
              ) : tourBanCards.length === 0 ? (
                'Nenhuma carta encontrada.'
              ) : (
                tourBanCards.map((card: BanlistCardItem) => {
                  const existingOverride = banOverrides[card.id];
                  const defaultVal: BanlistStatus = card.locked
                    ? 'forbidden'
                    : existingOverride?.status ||
                      (banMode === 'global' ? card.status : 'unlimited');
                  const currentVal = cardDraftStatus[card.id] ?? defaultVal;

                  return (
                    <article key={card.id} className="ban-card">
                      <img
                        src={card.imageUrl || '/assets/metaduel-emblem.svg'}
                        loading="lazy"
                        alt=""
                      />
                      <div>
                        <strong>{card.name}</strong>
                        <small>
                          ID {card.id} · Global: {TOUR_BAN_LABELS[card.status]}
                          {card.locked ? ' · Bloqueio permanente' : ''}
                        </small>
                        <div className="ban-actions">
                          <select
                            aria-label={`Banlist do torneio: ${card.name}`}
                            disabled={card.locked}
                            value={currentVal}
                            onChange={(e) =>
                              setCardDraftStatus((prev) => ({
                                ...prev,
                                [card.id]: e.target.value as BanlistStatus,
                              }))
                            }
                          >
                            {(Object.keys(TOUR_BAN_LABELS) as BanlistStatus[]).map((k) => (
                              <option key={k} value={k}>
                                {TOUR_BAN_LABELS[k]}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="secondary"
                            disabled={card.locked}
                            onClick={() =>
                              setBanOverrides((prev) => ({
                                ...prev,
                                [card.id]: {
                                  id: card.id,
                                  name: card.name,
                                  status: currentVal,
                                },
                              }))
                            }
                          >
                            {existingOverride ? 'Atualizar' : 'Definir'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            <div className="pagination">
              <button
                className="secondary"
                id="tour-ban-prev"
                type="button"
                disabled={banPage <= 1}
                onClick={() => setBanPage((p) => Math.max(1, p - 1))}
              >
                ← Anterior
              </button>
              <span id="tour-ban-page">
                Página {banPage} de {tourBanTotalPages}
              </span>
              <button
                className="secondary"
                id="tour-ban-next"
                type="button"
                disabled={banPage * 30 >= tourBanTotal}
                onClick={() => setBanPage((p) => p + 1)}
              >
                Próxima →
              </button>
            </div>

            <h3>
              Alterações exclusivas <small id="tour-ban-count">{overrideList.length} carta(s)</small>
            </h3>
            <div id="tour-ban-selected" className="ban-selected">
              {overrideList.length === 0
                ? 'Nenhuma alteração especial — será usada a lista inicial selecionada.'
                : overrideList.map((item) => (
                    <div key={item.id} className="ban-selected-row">
                      <span>
                        {item.name} — {TOUR_BAN_LABELS[item.status]}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setBanOverrides((prev) => {
                            const copy = { ...prev };
                            delete copy[item.id];
                            return copy;
                          })
                        }
                      >
                        Remover
                      </button>
                    </div>
                  ))}
            </div>
            <button
              type="button"
              className="secondary"
              id="tour-ban-clear"
              onClick={() => setBanOverrides({})}
            >
              Limpar alterações
            </button>
          </div>

          <div className="full divider-title">OURO E CHIPS DE PREMIAÇÃO</div>
          <p className="full footnote">
            Defina as quantidades por colocação. Os valores e as cartas serão entregues uma única
            vez ao pódio oficial, após o encerramento.
          </p>
          <div className="full md-tour-prize-grid">
            <label>
              1º lugar · Ouro
              <input
                id="tour-first-coins"
                type="number"
                min={0}
                max={50000}
                step={1}
                value={firstCoins}
                onChange={(e) => setFirstCoins(e.target.value)}
                required
              />
            </label>
            <label>
              1º lugar · Diamantes
              <input
                id="tour-first-diamonds"
                type="number"
                min={0}
                max={10000}
                step={1}
                value={firstDiamonds}
                onChange={(e) => setFirstDiamonds(e.target.value)}
                required
              />
            </label>
            <label>
              1º lugar · Chips
              <input
                id="tour-first-chips"
                type="number"
                min={0}
                max={1000}
                step={1}
                value={firstChips}
                onChange={(e) => setFirstChips(e.target.value)}
                required
              />
            </label>
            <label>
              2º lugar · Ouro
              <input
                id="tour-second-coins"
                type="number"
                min={0}
                max={50000}
                step={1}
                value={secondCoins}
                onChange={(e) => setSecondCoins(e.target.value)}
                required
              />
            </label>
            <label>
              2º lugar · Diamantes
              <input
                id="tour-second-diamonds"
                type="number"
                min={0}
                max={10000}
                step={1}
                value={secondDiamonds}
                onChange={(e) => setSecondDiamonds(e.target.value)}
                required
              />
            </label>
            <label>
              2º lugar · Chips
              <input
                id="tour-second-chips"
                type="number"
                min={0}
                max={1000}
                step={1}
                value={secondChips}
                onChange={(e) => setSecondChips(e.target.value)}
                required
              />
            </label>
            <label>
              3º lugar · Ouro
              <input
                id="tour-third-coins"
                type="number"
                min={0}
                max={50000}
                step={1}
                value={thirdCoins}
                onChange={(e) => setThirdCoins(e.target.value)}
                required
              />
            </label>
            <label>
              3º lugar · Diamantes
              <input
                id="tour-third-diamonds"
                type="number"
                min={0}
                max={10000}
                step={1}
                value={thirdDiamonds}
                onChange={(e) => setThirdDiamonds(e.target.value)}
                required
              />
            </label>
            <label>
              3º lugar · Chips
              <input
                id="tour-third-chips"
                type="number"
                min={0}
                max={1000}
                step={1}
                value={thirdChips}
                onChange={(e) => setThirdChips(e.target.value)}
                required
              />
            </label>
          </div>

          <div className="full divider-title">COSMÉTICOS DO PÓDIO (OPCIONAL)</div>
          <label>
            1º lugar · Cosmético
            <select
              id="tour-first-cosmetic"
              value={firstCosmetic}
              onChange={(e) => setFirstCosmetic(e.target.value)}
            >
              <option value="">Sem cosmético</option>
              {cosmetics.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name} ({c.type})
                </option>
              ))}
            </select>
          </label>
          <label>
            2º lugar · Cosmético
            <select
              id="tour-second-cosmetic"
              value={secondCosmetic}
              onChange={(e) => setSecondCosmetic(e.target.value)}
            >
              <option value="">Sem cosmético</option>
              {cosmetics.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name} ({c.type})
                </option>
              ))}
            </select>
          </label>
          <label>
            3º lugar · Cosmético
            <select
              id="tour-third-cosmetic"
              value={thirdCosmetic}
              onChange={(e) => setThirdCosmetic(e.target.value)}
            >
              <option value="">Sem cosmético</option>
              {cosmetics.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name} ({c.type})
                </option>
              ))}
            </select>
          </label>

          <div className="full divider-title">IMAGENS DOS TROFÉUS POR COLOCAÇÃO</div>
          <p className="full footnote">
            Envie PNG, JPG ou WebP (até 5 MB por imagem). Cada torneio pode ter troféus próprios de
            1º, 2º e 3º lugar. Campos vazios usam os modelos Ouro, Prata e Bronze.
          </p>
          <div className="full md-tour-trophies-grid md-tour-trophies-create">
            <label className="md-tour-trophy-upload">
              🥇 Troféu do campeão
              <input
                id="tour-first-trophy-file"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleCreateTrophyChange(1, e.target.files?.[0])}
              />
              <img
                id="tour-first-trophy-preview"
                src={createTrophyPreviews[1]}
                alt="Prévia do troféu do campeão"
              />
            </label>
            <label className="md-tour-trophy-upload">
              🥈 Troféu do vice-campeão
              <input
                id="tour-second-trophy-file"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleCreateTrophyChange(2, e.target.files?.[0])}
              />
              <img
                id="tour-second-trophy-preview"
                src={createTrophyPreviews[2]}
                alt="Prévia do troféu do vice-campeão"
              />
            </label>
            <label className="md-tour-trophy-upload">
              🥉 Troféu do terceiro lugar
              <input
                id="tour-third-trophy-file"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleCreateTrophyChange(3, e.target.files?.[0])}
              />
              <img
                id="tour-third-trophy-preview"
                src={createTrophyPreviews[3]}
                alt="Prévia do troféu de terceiro lugar"
              />
            </label>
          </div>

          <div className="full divider-title">CARTAS EXCLUSIVAS DO PÓDIO</div>
          <label>
            1º lugar
            <select
              id="tour-first"
              required
              value={firstCardId}
              onChange={(e) => setFirstCardId(e.target.value)}
            >
              <option value="">Escolha uma carta</option>
              {prizeCards.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            2º lugar
            <select
              id="tour-second"
              required
              value={secondCardId}
              onChange={(e) => setSecondCardId(e.target.value)}
            >
              <option value="">Escolha uma carta</option>
              {prizeCards.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            3º lugar
            <select
              id="tour-third"
              required
              value={thirdCardId}
              onChange={(e) => setThirdCardId(e.target.value)}
            >
              <option value="">Escolha uma carta</option>
              {prizeCards.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <div className="full form-actions">
            <button id="tour-submit" type="submit" className="primary" disabled={creating}>
              ✦ Publicar torneio
            </button>
            <span id="tour-result" role="status">
              {tourResultText}
            </span>
          </div>
        </form>
      </div>

      {/* BLOCO 2: BANNERS DO CIRCUITO */}
      <section
        className="tile form-tile tc-category-banner-panel"
        aria-labelledby="tc-category-banner-title"
      >
        <div className="tile-head">
          <div>
            <span className="eyebrow">BANNERS DO CIRCUITO · 0.16.160</span>
            <h2 id="tc-category-banner-title">Imagem das categorias de torneios</h2>
          </div>
        </div>
        <p>
          Substitua o card com textos por uma arte completa. Cadastre um banner para cada categoria,
          mesmo quando não houver evento agendado. A imagem específica de um torneio, quando
          enviada, tem prioridade durante o destaque daquele evento.
        </p>

        <div className="tc-category-banner-grid">
          {CATEGORY_CARDS.map((card) => {
            const actualUrl = catBannersQuery.data?.banners?.[card.key] || null;
            const previewUrl = catBlobUrls[card.key] || actualUrl || card.fallback;
            const busy = Boolean(catBusy[card.key]);
            return (
              <form
                key={card.key}
                className="tc-category-banner-card"
                data-tc-category={card.key}
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleCategoryBannerSave(card.key, card.heading);
                }}
              >
                <h3>{card.heading}</h3>
                <img data-tc-category-preview src={previewUrl} alt={card.alt} />
                <label>
                  Imagem horizontal (PNG, JPG ou WebP, até 5 MB)
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    data-tc-category-file
                    onChange={(e) => handleCategoryFileSelect(card.key, e.target.files?.[0])}
                  />
                </label>
                <div className="tc-category-banner-actions">
                  <button
                    type="submit"
                    className="primary"
                    data-tc-category-save
                    disabled={busy}
                  >
                    Salvar banner
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    data-tc-category-reset
                    disabled={busy}
                    onClick={() => void handleCategoryBannerReset(card.key, card.heading)}
                  >
                    Restaurar padrão
                  </button>
                </div>
              </form>
            );
          })}
        </div>

        <p
          id="tc-category-banner-status"
          className={catStatus.error ? 'error' : undefined}
          role="status"
          aria-live="polite"
        >
          {catStatus.text}
        </p>
      </section>

      {/* BLOCO 3: AGENDA DA ARENA - BANNER DE TORNEIO PUBLICADO */}
      <div className="tile form-tile">
        <div className="tile-head">
          <div>
            <span className="eyebrow">AGENDA DA ARENA</span>
            <h2>Banner de torneio publicado</h2>
          </div>
        </div>
        <form
          id="tour-existing-banner-form"
          className="tournament-form"
          onSubmit={handleExistingBannerSubmit}
        >
          <label className="full">
            Torneio existente
            <select
              id="tour-existing-select"
              required
              value={existingBannerTourId}
              onChange={(e) => setExistingBannerTourId(e.target.value)}
            >
              <option value="">Selecione um torneio</option>
              {tournaments.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  #{t.id} · {t.title} · {t.status}
                </option>
              ))}
            </select>
          </label>
          <label className="full">
            Nova imagem
            <input
              id="tour-existing-banner-file"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              required
              onChange={(e) => setExistingBannerFile(e.target.files?.[0] || null)}
            />
          </label>
          <div className="full form-actions">
            <button
              id="tour-existing-banner-save"
              className="primary"
              type="submit"
              disabled={updatingExistingBanner}
            >
              Atualizar banner
            </button>
          </div>
        </form>
      </div>

      {/* BLOCO 4: ADMINISTRAÇÃO DO CIRCUITO - GERENCIAR TORNEIOS PUBLICADOS */}
      <article className="tile form-tile tc-admin-manager">
        <div className="tile-head">
          <div>
            <span className="eyebrow">ADMINISTRAÇÃO DO CIRCUITO</span>
            <h2>Gerenciar torneios publicados</h2>
          </div>
        </div>
        <p>
          Editar somente antes do início. Cancelamentos e resultados manuais exigem justificativa e
          ficam registrados em auditoria.
        </p>

        <div className="tc-admin-toolbar">
          <label>
            Torneio
            <select
              id="tc-admin-select"
              value={selectedTourId ? String(selectedTourId) : ''}
              onChange={(e) => {
                const nextId = Number(e.target.value || 0);
                setSelectedTourId(nextId);
                if (!nextId) setTcNotice({ text: '', error: false });
              }}
            >
              <option value="">Selecione um torneio</option>
              {tournaments.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  #{t.id} · {t.title} ({t.status})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="secondary"
            id="tc-admin-refresh"
            onClick={() => {
              void listQuery.refetch();
              if (selectedTourId) {
                void detailQuery.refetch();
                void auditQuery.refetch();
              }
            }}
          >
            ↻ Atualizar lista
          </button>
        </div>

        <div
          id="tc-admin-notice"
          className={tcNotice.error ? 'error' : undefined}
          role="status"
          aria-live="polite"
        >
          {detailQuery.isPending && selectedTourId > 0 ? 'Carregando torneio…' : tcNotice.text}
        </div>

        <form
          id="tc-admin-edit-form"
          className="tournament-form"
          hidden={!currentDetail || !selectedTourId}
          onSubmit={(e) => {
            e.preventDefault();
            editTourMutation.mutate();
          }}
        >
          <label className="full">
            Nome
            <input
              id="tc-admin-title"
              maxLength={100}
              minLength={4}
              required
              disabled={!editable}
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
            />
          </label>
          <label>
            Categoria
            <select
              id="tc-admin-category"
              disabled={!editable || Boolean(currentDetail?.tournament.requiredAttribute)}
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value as TournamentCategory)}
            >
              <option value="weekly">Semanal</option>
              <option value="monthly">Mensal</option>
              <option value="flash">Modo Blitz</option>
              <option value="special">Especial</option>
            </select>
          </label>
          {currentDetail?.tournament.requiredAttribute && <p className="full">Atributo obrigatório: <strong>{attributeLabel(currentDetail.tournament.requiredAttribute)}</strong> (fixado na publicação).</p>}
          <label>
            Patente exigida
            <select id="tc-admin-patent" disabled={!editable || (currentDetail?.participants?.length ?? 0) > 0} value={editPatent} onChange={(e) => setEditPatent(e.target.value)}>
              <option value="">Todas as patentes</option>
              {RANK_TIERS.map(tier => <option key={tier.color} value={tier.color}>Somente {tier.name}</option>)}
            </select>
            <small>Alterável somente antes do início e enquanto não houver inscritos.</small>
          </label>
          <label>
            Taxa de inscrição
            <select id="tc-admin-fee-currency" disabled={!editable || (currentDetail?.participants?.length ?? 0) > 0} value={editFeeCurrency} onChange={(e) => { setEditFeeCurrency(e.target.value); if (!e.target.value) setEditFeeAmount(''); }}>
              <option value="">Grátis</option><option value="coins">Ouro</option><option value="diamonds">Diamantes</option><option value="chips">Chips</option>
            </select>
            <small>Sem recurso selecionado, a inscrição é gratuita.</small>
          </label>
          {editFeeCurrency && <label>
            Valor da taxa
            <input id="tc-admin-fee-amount" type="number" min="1" max="1000000000" step="1" required disabled={!editable || (currentDetail?.participants?.length ?? 0) > 0} value={editFeeAmount} onChange={e => setEditFeeAmount(e.target.value)} />
          </label>}
          <label>
            Vagas
            <select
              id="tc-admin-capacity"
              disabled={!editable}
              value={editCapacity}
              onChange={(e) => setEditCapacity(e.target.value)}
            >
              <option value="4">4</option>
              <option value="8">8</option>
              <option value="16">16</option>
              <option value="32">32</option>
              <option value="64">64</option>
            </select>
          </label>
          <label>
            Data e horário
            <input
              id="tc-admin-start"
              type="datetime-local"
              required
              disabled={!editable}
              value={editStart}
              onChange={(e) => setEditStart(e.target.value)}
            />
          </label>
          <label>
            <input
              id="tc-admin-checkin"
              type="checkbox"
              disabled={!editable}
              checked={editCheckin}
              onChange={(e) => setEditCheckin(e.target.checked)}
            />{' '}
            Exigir check-in
          </label>
          <label className="full">
            Descrição
            <textarea
              id="tc-admin-description"
              rows={2}
              maxLength={500}
              disabled={!editable}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
            />
          </label>
          <label className="full">
            Regulamento específico
            <textarea
              id="tc-admin-rules"
              rows={4}
              maxLength={6000}
              disabled={!editable}
              value={editRules}
              onChange={(e) => setEditRules(e.target.value)}
            />
          </label>

          <div className="full divider-title">RECOMPENSAS DO PÓDIO</div>
          <div id="tc-admin-prizes" className="full tc-admin-prizes">
            {editPrizes.map((p, idx) => (
              <fieldset key={p.placement} className="tc-admin-prize" data-place={p.placement}>
                <legend>{p.placement}º LUGAR</legend>
                <label>
                  Ouro
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    required
                    disabled={!editable}
                    value={p.coins}
                    onChange={(e) =>
                      setEditPrizes((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, coins: Number(e.target.value) } : row,
                        ),
                      )
                    }
                  />
                </label>
                <label>
                  Chips
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    required
                    disabled={!editable}
                    value={p.chips}
                    onChange={(e) =>
                      setEditPrizes((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, chips: Number(e.target.value) } : row,
                        ),
                      )
                    }
                  />
                </label>
                <label>
                  Diamantes
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    required
                    disabled={!editable}
                    value={p.diamonds}
                    onChange={(e) =>
                      setEditPrizes((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, diamonds: Number(e.target.value) } : row,
                        ),
                      )
                    }
                  />
                </label>
                <label>
                  Carta
                  <select
                    required
                    disabled={!editable}
                    value={String(p.cardId || '')}
                    onChange={(e) =>
                      setEditPrizes((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, cardId: Number(e.target.value) } : row,
                        ),
                      )
                    }
                  >
                    {prizeCards.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Cosmético
                  <select
                    disabled={!editable}
                    value={p.cosmeticKey}
                    onChange={(e) =>
                      setEditPrizes((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, cosmeticKey: e.target.value } : row,
                        ),
                      )
                    }
                  >
                    <option value="">Sem cosmético</option>
                    {cosmetics.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.name} · {c.type}
                      </option>
                    ))}
                  </select>
                </label>
              </fieldset>
            ))}
          </div>

          <div className="full tc-admin-toolbar">
            <button
              className="primary"
              id="tc-admin-save"
              type="submit"
              disabled={!editable || editTourMutation.isPending}
            >
              Salvar alterações
            </button>
            <button
              className="secondary"
              id="tc-admin-cancel"
              type="button"
              disabled={!canCancel}
              onClick={async () => {
                if (!selectedTourId) return;
                const reason = await promptDialog({
                  title: 'Cancelar torneio',
                  message: `Cancelar o torneio #${selectedTourId}? Jogadores não poderão continuar esta competição.`,
                  label: 'Motivo do cancelamento (mínimo 8 caracteres)',
                  minLength: 8,
                  multiline: true,
                  confirmLabel: 'Cancelar torneio',
                  cancelLabel: 'Voltar',
                  tone: 'danger',
                });
                if (reason === null) return;
                try {
                  await cancelAdminTournament(selectedTourId, reason);
                  notifyAdmin({ text: 'Torneio cancelado.', error: false });
                  await Promise.all([
                    qc.invalidateQueries({ queryKey: ['admin', 'tournaments'] }),
                    qc.invalidateQueries({ queryKey: ['admin', 'tournament', selectedTourId] }),
                    qc.invalidateQueries({
                      queryKey: ['admin', 'tournament-audit', selectedTourId],
                    }),
                  ]);
                } catch (err) {
                  notifyAdmin({
                    text: err instanceof Error ? err.message : 'Erro ao cancelar.',
                    error: true,
                  });
                }
              }}
            >
              Cancelar torneio
            </button>
            <button
              className="secondary"
              id="tc-admin-delete"
              type="button"
              disabled={!canDelete}
              onClick={async () => {
                if (!selectedTourId) return;
                if (
                  !await confirmDialog(
                    `Excluir permanentemente o torneio vazio #${selectedTourId}? Esta ação não pode ser desfeita.`,
                  )
                ) {
                  return;
                }
                try {
                  await deleteAdminTournament(selectedTourId);
                  setSelectedTourId(0);
                  notifyAdmin({ text: 'Torneio vazio excluído.', error: false });
                  await qc.invalidateQueries({ queryKey: ['admin', 'tournaments'] });
                } catch (err) {
                  notifyAdmin({
                    text: err instanceof Error ? err.message : 'Erro ao excluir.',
                    error: true,
                  });
                }
              }}
            >
              Excluir sem inscrições
            </button>
          </div>
        </form>

        <form
          id="tc-admin-trophies-form"
          className="md-tour-existing-trophy-form"
          hidden={!currentDetail || !selectedTourId}
          onSubmit={handleSaveExistingTrophies}
        >
          <div className="full divider-title">ARTES DOS TROFÉUS DESTE TORNEIO</div>
          <p className="footnote">
            Edite o pódio mesmo após o torneio começar ou terminar. As imagens também serão exibidas
            nas conquistas dos campeões. Não altera as recompensas entregues.
          </p>
          <div id="tc-admin-trophy-grid" className="md-tour-trophies-grid">
            {([1, 2, 3] as const).map((place) => {
              const label = ['🥇 Campeão', '🥈 Vice-campeão', '🥉 3º lugar'][place - 1];
              const previewUrl = editTrophyPreviews[place] || FALLBACK_TROPHY[place];
              const isReset = Boolean(editTrophyResets[place]);
              return (
                <label
                  key={place}
                  className="md-tour-trophy-upload"
                  data-trophy-place={place}
                >
                  <b>{label}</b>
                  <img
                    data-trophy-preview
                    src={previewUrl}
                    alt={`Troféu atual da colocação ${place}`}
                  />
                  <span>Selecionar nova imagem</span>
                  <input
                    type="file"
                    data-trophy-file
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (
                        file &&
                        (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
                          !file.size ||
                          file.size > 5 * 1024 * 1024)
                      ) {
                        e.target.value = '';
                        notifyAdmin({
                          text: 'Imagem inválida. Use PNG/JPG/WebP até 5 MB.',
                          error: true,
                        });
                        return;
                      }
                      setEditTrophyFiles((prev) => ({ ...prev, [place]: file || null }));
                      if (file) {
                        setEditTrophyResets((prev) => ({ ...prev, [place]: false }));
                        setEditTrophyPreviews((prev) => ({
                          ...prev,
                          [place]: URL.createObjectURL(file),
                        }));
                      } else {
                        const existing = currentDetail?.prizes?.find(
                          (p) => Number(p.placement) === place,
                        );
                        setEditTrophyPreviews((prev) => ({
                          ...prev,
                          [place]: existing?.trophyImage || FALLBACK_TROPHY[place],
                        }));
                      }
                    }}
                  />
                  <span className="md-tour-trophy-default">
                    <input
                      type="checkbox"
                      data-trophy-reset
                      checked={isReset}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setEditTrophyResets((prev) => ({ ...prev, [place]: checked }));
                        if (checked) {
                          setEditTrophyFiles((prev) => ({ ...prev, [place]: null }));
                          setEditTrophyPreviews((prev) => ({
                            ...prev,
                            [place]: FALLBACK_TROPHY[place],
                          }));
                        } else {
                          const existing = currentDetail?.prizes?.find(
                            (p) => Number(p.placement) === place,
                          );
                          setEditTrophyPreviews((prev) => ({
                            ...prev,
                            [place]: existing?.trophyImage || FALLBACK_TROPHY[place],
                          }));
                        }
                      }}
                    />{' '}
                    Restaurar imagem padrão
                  </span>
                </label>
              );
            })}
          </div>
          <button
            type="submit"
            id="tc-admin-trophies-save"
            className="primary"
            disabled={savingTrophies}
          >
            Salvar imagens dos troféus
          </button>
        </form>

        <div className="tc-admin-table-wrap" id="tc-admin-participants">
          {currentDetail && selectedTourId > 0 ? (
            <>
              <h3>Participantes ({currentDetail.participants.length})</h3>
              {currentDetail.participants.length === 0 ? (
                <p>Sem inscrições.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Jogador</th>
                      <th>Estado</th>
                      <th>Check-in</th>
                      <th>Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentDetail.participants.map((p) => (
                      <tr key={p.id}>
                        <td>
                          {<PlayerName name={p.username} userId={p.id}/>} (#{p.id})
                        </td>
                        <td>{p.status}</td>
                        <td>{p.checkedIn ? '✓' : '—'}</td>
                        <td>
                          {editable ? (
                            <button
                              type="button"
                              className="secondary"
                              onClick={async () => {
                                const userId = Number(p.userId ?? p.id);
                                const reason = await promptDialog({
                                  title: 'Remover inscrição',
                                  message: `Retirar o jogador #${userId} deste torneio?`,
                                  label: 'Motivo',
                                  minLength: 1,
                                  multiline: true,
                                  confirmLabel: 'Remover inscrição',
                                  tone: 'danger',
                                });
                                if (reason === null) return;
                                try {
                                  await removeTournamentParticipant(
                                    selectedTourId,
                                    userId,
                                    reason,
                                  );
                                  notifyAdmin({ text: 'Inscrição removida.', error: false });
                                  await Promise.all([
                                    qc.invalidateQueries({
                                      queryKey: ['admin', 'tournament', selectedTourId],
                                    }),
                                    qc.invalidateQueries({
                                      queryKey: ['admin', 'tournament-audit', selectedTourId],
                                    }),
                                  ]);
                                } catch (err) {
                                  notifyAdmin({
                                    text:
                                      err instanceof Error
                                        ? err.message
                                        : 'Erro ao remover inscrição.',
                                    error: true,
                                  });
                                }
                              }}
                            >
                              Remover
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          ) : null}
        </div>

        <div className="tc-admin-table-wrap" id="tc-admin-matches">
          {currentDetail && selectedTourId > 0 ? (
            <>
              <h3>Confrontos ({currentDetail.matches.length})</h3>
              {currentDetail.matches.length === 0 ? (
                <p>O chaveamento será sorteado no início do torneio.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Rodada</th>
                      <th>Duelo</th>
                      <th>Situação</th>
                      <th>Resultado administrativo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentDetail.matches.map((m) => {
                      const canResolve =
                        m.status === 'ready' && Boolean(m.player1Id && m.player2Id);
                      const selectedWinner = matchWinners[m.id] ?? Number(m.player1Id || 0);
                      return (
                        <tr key={m.id}>
                          <td>{m.round}</td>
                          <td>
                            {<PlayerName name={m.player1 || 'A definir'} userId={m.player1Id}/>} x {<PlayerName name={m.player2 || 'A definir'} userId={m.player2Id}/>}
                          </td>
                          <td>{m.status}</td>
                          <td>
                            {canResolve ? (
                              <>
                                <select
                                  aria-label={`Vencedor do confronto ${m.id}`}
                                  id={`tc-winner-${m.id}`}
                                  value={String(selectedWinner)}
                                  onChange={(e) =>
                                    setMatchWinners((prev) => ({
                                      ...prev,
                                      [m.id]: Number(e.target.value),
                                    }))
                                  }
                                >
                                  <option value={String(m.player1Id)}>{m.player1}</option>
                                  <option value={String(m.player2Id)}>{m.player2}</option>
                                </select>
                                <button
                                  className="secondary"
                                  type="button"
                                  onClick={async () => {
                                    const reason = await promptDialog({
                                      title: 'Resultado administrativo',
                                      message: `Motivo para resultado administrativo no confronto #${m.id}.`,
                                      label: 'Motivo',
                                      minLength: 1,
                                      multiline: true,
                                      confirmLabel: 'Continuar',
                                    });
                                    if (reason === null) return;
                                    if (
                                      !await confirmDialog(
                                        `Confirmar resultado manual para o jogador #${selectedWinner}? Pode avançar a chave e entregar premiação ao encerrar.`,
                                      )
                                    ) {
                                      return;
                                    }
                                    try {
                                      await setTournamentMatchResult(selectedTourId, m.id, {
                                        winnerId: selectedWinner,
                                        forfeit: false,
                                        reason,
                                      });
                                      notifyAdmin({
                                        text: 'Resultado registrado e chave atualizada.',
                                        error: false,
                                      });
                                      await Promise.all([
                                        qc.invalidateQueries({
                                          queryKey: ['admin', 'tournament', selectedTourId],
                                        }),
                                        qc.invalidateQueries({
                                          queryKey: ['admin', 'tournament-audit', selectedTourId],
                                        }),
                                      ]);
                                    } catch (err) {
                                      notifyAdmin({
                                        text:
                                          err instanceof Error
                                            ? err.message
                                            : 'Erro ao registrar resultado.',
                                        error: true,
                                      });
                                    }
                                  }}
                                >
                                  Resultado
                                </button>
                                <button
                                  className="secondary"
                                  type="button"
                                  onClick={async () => {
                                    const reason = await promptDialog({
                                      title: 'Declarar W.O.',
                                      message: `Motivo para W.O. no confronto #${m.id}.`,
                                      label: 'Motivo',
                                      minLength: 1,
                                      multiline: true,
                                      confirmLabel: 'Continuar',
                                    });
                                    if (reason === null) return;
                                    if (
                                      !await confirmDialog(
                                        `Confirmar W.O. para o jogador #${selectedWinner}? Pode avançar a chave e entregar premiação ao encerrar.`,
                                      )
                                    ) {
                                      return;
                                    }
                                    try {
                                      await setTournamentMatchResult(selectedTourId, m.id, {
                                        winnerId: selectedWinner,
                                        forfeit: true,
                                        reason,
                                      });
                                      notifyAdmin({
                                        text: 'Resultado registrado e chave atualizada.',
                                        error: false,
                                      });
                                      await Promise.all([
                                        qc.invalidateQueries({
                                          queryKey: ['admin', 'tournament', selectedTourId],
                                        }),
                                        qc.invalidateQueries({
                                          queryKey: ['admin', 'tournament-audit', selectedTourId],
                                        }),
                                      ]);
                                    } catch (err) {
                                      notifyAdmin({
                                        text:
                                          err instanceof Error ? err.message : 'Erro ao registrar W.O.',
                                        error: true,
                                      });
                                    }
                                  }}
                                >
                                  W.O.
                                </button>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </>
          ) : null}
        </div>

        <div className="tc-admin-table-wrap" id="tc-admin-audit">
          {selectedTourId > 0 ? (
            <>
              <h3>Auditoria de modificações</h3>
              {auditQuery.isError ? (
                <p>
                  Falha na auditoria:{' '}
                  {auditQuery.error instanceof Error ? auditQuery.error.message : 'Erro'}
                </p>
              ) : !(auditQuery.data?.actions ?? []).length ? (
                <p>Nenhuma alteração administrativa registrada.</p>
              ) : (
                <div className="tc-admin-audit-list">
                  {(auditQuery.data?.actions ?? []).map((a) => (
                    <div key={a.id}>
                      <b>{a.actionType}</b>
                      <span>
                        {a.actor} · {new Date(a.createdAt).toLocaleString('pt-BR')}
                      </span>
                      <small>{a.reason || ''}</small>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>
      </article>
    </section>
  );
}
