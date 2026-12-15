import { PlayerName, cachedPlayerLabel } from '@/components/shared/player-name/PlayerName';
import { useState } from 'react';
import {
  Crown,
  Gift,
  LayoutDashboard,
  Mail,
  Medal,
  Megaphone,
  Search,
  Settings,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import ClanOverviewAAA from './ClanOverviewAAA';
import ClanTrophyShowcase from './ClanTrophyShowcase';
import './clans-aaa.css';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { ApiError } from '@/lib/api';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { toast } from '@/lib/toast';
import { useSectionHero } from '@/lib/useSectionHero';
import { useSession } from '@/features/auth/hooks/useSession';
import type { ChatNavigationState } from '@/features/chat/pages/ChatPage';
import {
  applyToClan,
  challengeClanWar,
  claimClanMission,
  clanImageProblem,
  CLAN_IMAGE_TYPES,
  confirmDisbandClan,
  createClan,
  deleteClanAnnouncement,
  distributeClanVault,
  donateToClanVault,
  fetchClanCenter,
  fetchClanCost,
  fetchClanDetail,
  fetchClansRanking,
  fetchMyClan,
  kickClanMember,
  leaveClan,
  postClanAnnouncement,
  prepareDisbandClan,
  respondClanRequest,
  respondClanWar,
  searchClans,
  updateClanSettings,
  updateMemberRole,
  uploadClanBanner,
  uploadClanLogo,
  type ClanCurrency,
  type ClanSummaryItem,
  type ClanWar,
  type ClanWarDecision,
} from '@/features/clans/services/clans.service';
import { confirmDialog } from '@/components/shared/dialogs/gameDialog.store';

type ClanMenu = 'mine' | 'ranking' | 'search' | 'requests' | 'create';
type ClanSubTab = 'overview' | 'members' | 'wars' | 'missions' | 'rewards' | 'settings';

const WAR_STATUS_LABELS: Record<ClanWar['status'], string> = {
  pending: 'Aguardando resposta',
  active: 'Guerra em andamento',
  completed: 'Guerra encerrada',
  declined: 'Desafio recusado',
  cancelled: 'Desafio cancelado',
};

const CURRENCY_LABELS: Record<ClanCurrency, string> = {
  coins: 'Ouro',
  diamonds: 'Diamantes',
  tournament_chips: 'Chips de Torneio',
};

const CURRENCY_SYMBOLS: Record<ClanCurrency, string> = {
  coins: '◈',
  diamonds: '◆',
  tournament_chips: '🎟',
};

const IMAGE_ACCEPT = CLAN_IMAGE_TYPES.join(',');

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

const ROLE_LABELS: Record<string, string> = {
  leader: 'Líder',
  vice_leader: 'Vice-líder',
  officer: 'Administrador',
  member: 'Membro',
  recruit: 'Recruta',
};

export default function ClansPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: sessionUser } = useSession();
  const hero = useSectionHero('clans');

  const [menu, setMenu] = useState<ClanMenu>('mine');
  const [subTab, setSubTab] = useState<ClanSubTab>('overview');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const [createName, setCreateName] = useState('');
  const [createTag, setCreateTag] = useState('');
  const [createEmblem, setCreateEmblem] = useState('⚔');
  const [createDesc, setCreateDesc] = useState('');
  const [createCurrency, setCreateCurrency] = useState<'coins' | 'diamonds'>('coins');

  const [announcementText, setAnnouncementText] = useState('');
  const [announcementPinned, setAnnouncementPinned] = useState(false);

  const [warRivalId, setWarRivalId] = useState('');
  const [donateAmount, setDonateAmount] = useState('');
  const [distributeUserId, setDistributeUserId] = useState('');
  const [distributeCurrency, setDistributeCurrency] = useState<ClanCurrency>('coins');
  const [distributeAmount, setDistributeAmount] = useState('');
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  // As chaves forçam o <input type="file"> a limpar depois de um envio bem-sucedido.
  const [bannerInputKey, setBannerInputKey] = useState(0);
  const [logoInputKey, setLogoInputKey] = useState(0);

  const [memberActionsId, setMemberActionsId] = useState<number | null>(null);
  const [previewClanId, setPreviewClanId] = useState<number | null>(null);

  const [editName, setEditName] = useState('');
  const [editTag, setEditTag] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editEmblem, setEditEmblem] = useState('⚔');
  const [settingsLoadedId, setSettingsLoadedId] = useState<number | null>(null);

  const [disbandOpen, setDisbandOpen] = useState(false);
  const [disbandReason, setDisbandReason] = useState('');
  const [disbandPrepared, setDisbandPrepared] = useState<{
    clanId: number;
    reason: string;
    token: string;
    confirmation: string;
    clanName: string;
  } | null>(null);
  const [disbandConfirmInput, setDisbandConfirmInput] = useState('');

  const myClanQuery = useQuery({
    queryKey: queryKeys.clans.mine,
    queryFn: fetchMyClan,
    refetchInterval: menu === 'mine' ? 30000 : false,
    refetchIntervalInBackground: false,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const clanCenterQuery = useQuery({
    queryKey: ['clans', 'center', myClanQuery.data?.clan?.id ?? 0],
    queryFn: fetchClanCenter,
    enabled: Boolean(myClanQuery.data?.clan),
    refetchInterval: menu === 'mine' ? 30000 : false,
    refetchIntervalInBackground: false,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const costQuery = useQuery({
    queryKey: ['clans', 'cost'],
    queryFn: fetchClanCost,
    enabled: menu === 'create',
    staleTime: CACHE_TIMES.STATIC.staleTime,
  });

  const myClan = myClanQuery.data?.clan ?? null;
  const rawCenter = clanCenterQuery.data?.center;
  const center = myClan && rawCenter?.clanId === myClan.id ? rawCenter : null;

  const rankingQuery = useQuery({
    queryKey: queryKeys.clans.list,
    queryFn: fetchClansRanking,
    // A aba de guerras usa o ranking como lista de rivais (mesma fonte do legado).
    enabled: menu === 'ranking' || (menu === 'mine' && Boolean(myClan) && (subTab === 'overview' || (subTab === 'wars' && Boolean(center?.canWar)))),
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const searchQuery = useQuery({
    queryKey: ['clans', 'search', appliedSearch],
    queryFn: () => searchClans(appliedSearch),
    enabled: menu === 'search' && appliedSearch.length >= 2,
  });

  const previewQuery = useQuery({
    queryKey: ['clans', 'detail', previewClanId],
    queryFn: () => fetchClanDetail(previewClanId!),
    enabled: previewClanId !== null,
  });

  const isLeader = myClan?.viewerRole === 'leader';
  const canReviewRequests =
    myClan?.viewerRole === 'leader' ||
    myClan?.viewerRole === 'vice_leader' ||
    myClan?.viewerRole === 'officer';
  const canManageRoles = myClan?.viewerRole === 'leader' || myClan?.viewerRole === 'vice_leader';
  // Distribuir exige distribute_* no back: só líder e vice-líder.
  const canDistribute = canManageRoles;
  // O back decide quem publica/remove avisos e quem guerreia; o cargo é só o fallback enquanto carrega.
  const canAnnounce = center ? Boolean(center.canAnnounce) : canReviewRequests;
  const canWar = Boolean(center?.canWar);
  const pendingRequests = myClan?.requests ?? [];
  const wars = center?.wars ?? [];
  const openWar = wars.find((w) => w.status === 'pending' || w.status === 'active') ?? null;
  const memberActionsTarget =
    memberActionsId !== null
      ? (myClan?.members ?? []).find((m) => Number(m.id) === memberActionsId) ?? null
      : null;

  if (myClan && subTab === 'settings' && settingsLoadedId !== myClan.id) {
    setEditName(myClan.name);
    setEditTag(myClan.tag);
    setEditDesc(myClan.description || '');
    setEditEmblem(myClan.emblem || '⚔');
    setSettingsLoadedId(myClan.id);
  }

  const invalidateClans = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.clans.mine }),
      qc.invalidateQueries({ queryKey: queryKeys.clans.list }),
      qc.invalidateQueries({ queryKey: ['clans', 'center'] }),
      qc.invalidateQueries({ queryKey: queryKeys.auth.session }),
    ]);
  };

  const applyMutation = useMutation({
    mutationFn: (clanId: number) => applyToClan(clanId, 'Solicitação via Central de Clãs'),
    onSuccess: async () => {
      await invalidateClans();
      toast({ title: 'Solicitação enviada ao clã!', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Não foi possível solicitar entrada',
        description: err instanceof ApiError ? err.message : 'Tente novamente.',
        variant: 'warning',
      });
    },
  });

  const createClanMutation = useMutation({
    mutationFn: () =>
      createClan({
        name: createName.trim(),
        tag: createTag.trim().toUpperCase(),
        description: createDesc.trim(),
        emblem: createEmblem.trim() || '⚔',
        currency: createCurrency,
      }),
    onSuccess: async () => {
      await invalidateClans();
      setMenu('mine');
      toast({ title: 'Clã fundado com sucesso!', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao criar clã',
        description: err instanceof ApiError ? err.message : 'Verifique os dados e seu saldo.',
        variant: 'destructive',
      });
    },
  });

  const requestDecisionMutation = useMutation({
    mutationFn: ({ requestId, decision }: { requestId: number; decision: 'accept' | 'reject' }) =>
      respondClanRequest(myClan!.id, requestId, decision),
    onSuccess: async (_res, vars) => {
      await invalidateClans();
      toast({
        title: vars.decision === 'accept' ? 'Membro aceito no clã!' : 'Solicitação recusada',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao responder solicitação',
        description: err instanceof ApiError ? err.message : 'Tente novamente.',
        variant: 'destructive',
      });
    },
  });

  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: number; role: string }) =>
      updateMemberRole(myClan!.id, userId, role),
    onSuccess: async () => {
      await invalidateClans();
      toast({ title: 'Cargo atualizado!', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao alterar cargo',
        description: err instanceof ApiError ? err.message : 'Sem permissão.',
        variant: 'destructive',
      });
    },
  });

  const kickMutation = useMutation({
    mutationFn: (userId: number) => kickClanMember(myClan!.id, userId),
    onSuccess: async () => {
      await invalidateClans();
      toast({ title: 'Membro removido do clã' });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao remover membro',
        description: err instanceof ApiError ? err.message : 'Sem permissão.',
        variant: 'destructive',
      });
    },
  });

  const leaveMutation = useMutation({
    mutationFn: () => leaveClan(myClan!.id),
    onSuccess: async () => {
      await invalidateClans();
      toast({ title: 'Você saiu do clã.' });
    },
    onError: (err) => {
      toast({
        title: 'Não foi possível sair',
        description: err instanceof ApiError ? err.message : 'Tente novamente.',
        variant: 'destructive',
      });
    },
  });

  const saveSettingsMutation = useMutation({
    mutationFn: () =>
      updateClanSettings(myClan!.id, {
        name: editName.trim(),
        tag: editTag.trim().toUpperCase(),
        description: editDesc.trim(),
        emblem: editEmblem.trim() || '⚔',
      }),
    onSuccess: async () => {
      await invalidateClans();
      toast({ title: 'Configurações do clã atualizadas!', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao salvar',
        description: err instanceof ApiError ? err.message : 'Verifique os campos.',
        variant: 'destructive',
      });
    },
  });

  const claimMissionMutation = useMutation({
    mutationFn: (missionKey: string) => claimClanMission(myClan!.id, missionKey),
    onSuccess: async (res) => {
      await invalidateClans();
      toast({
        title: 'Missão do clã resgatada!',
        description: res.coinsAwarded
          ? `+${res.coinsAwarded.toLocaleString('pt-BR')} Ouro adicionados ao cofre do clã.`
          : undefined,
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao resgatar missão',
        description: err instanceof ApiError ? err.message : 'Tente novamente.',
        variant: 'destructive',
      });
    },
  });

  const deleteAnnouncementMutation = useMutation({
    mutationFn: (announcementId: number) => deleteClanAnnouncement(myClan!.id, announcementId),
    onSuccess: async () => {
      await invalidateClans();
      toast({ title: 'Aviso removido.', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao remover aviso',
        description: errorMessage(err, 'Tente novamente.'),
        variant: 'destructive',
      });
    },
  });

  const warChallengeMutation = useMutation({
    mutationFn: (rivalClanId: number) => challengeClanWar(myClan!.id, rivalClanId),
    onSuccess: async () => {
      setWarRivalId('');
      await invalidateClans();
      toast({ title: 'Desafio de guerra enviado à liderança rival!', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Não foi possível desafiar',
        description: errorMessage(err, 'Tente novamente.'),
        variant: 'destructive',
      });
    },
  });

  const warRespondMutation = useMutation({
    mutationFn: ({ warId, decision }: { warId: number; decision: ClanWarDecision }) =>
      respondClanWar(myClan!.id, warId, decision),
    onSuccess: async (_res, vars) => {
      await invalidateClans();
      toast({
        title:
          vars.decision === 'accept'
            ? 'Guerra iniciada! Duração: 72 horas.'
            : vars.decision === 'decline'
              ? 'Desafio recusado.'
              : 'Convite de guerra cancelado.',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao responder a guerra',
        description: errorMessage(err, 'Tente novamente.'),
        variant: 'destructive',
      });
    },
  });

  const donateMutation = useMutation({
    mutationFn: (amount: number) => donateToClanVault(myClan!.id, amount),
    onSuccess: async () => {
      setDonateAmount('');
      await invalidateClans();
      toast({ title: 'Doação registrada no cofre.', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao doar',
        description: errorMessage(err, 'Tente novamente.'),
        variant: 'destructive',
      });
    },
  });

  const distributeMutation = useMutation({
    mutationFn: (payload: { userId: number; currency: ClanCurrency; amount: number }) =>
      distributeClanVault(myClan!.id, payload),
    onSuccess: async () => {
      setDistributeAmount('');
      await invalidateClans();
      toast({ title: 'Recursos distribuídos com sucesso.', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao distribuir',
        description: errorMessage(err, 'Tente novamente.'),
        variant: 'destructive',
      });
    },
  });

  const bannerMutation = useMutation({
    mutationFn: (file: File) => uploadClanBanner(myClan!.id, file),
    onSuccess: async () => {
      setBannerFile(null);
      setBannerInputKey((k) => k + 1);
      await invalidateClans();
      toast({ title: 'Banner atualizado!', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao enviar o banner',
        description: errorMessage(err, 'Tente novamente.'),
        variant: 'destructive',
      });
    },
  });

  const logoMutation = useMutation({
    mutationFn: (file: File) => uploadClanLogo(myClan!.id, file),
    onSuccess: async () => {
      setLogoFile(null);
      setLogoInputKey((k) => k + 1);
      await invalidateClans();
      toast({ title: 'Logo personalizada atualizada!', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao enviar a logo',
        description: errorMessage(err, 'Tente novamente.'),
        variant: 'destructive',
      });
    },
  });

  function submitImage(file: File | null, mutate: (file: File) => void) {
    const problem = clanImageProblem(file);
    if (problem) {
      toast({ title: 'Imagem inválida', description: problem, variant: 'warning' });
      return;
    }
    mutate(file!);
  }

  async function submitDonation() {
    const amount = Number(donateAmount);
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 100_000_000) {
      toast({ title: 'Informe uma quantidade válida de Diamantes.', variant: 'warning' });
      return;
    }
    if (
      !await confirmDialog(
        `Doar ${amount.toLocaleString('pt-BR')} Diamantes do seu saldo pessoal para o cofre do clã?`,
      )
    ) {
      return;
    }
    donateMutation.mutate(amount);
  }

  async function submitDistribution() {
    const userId = Number(distributeUserId);
    const amount = Number(distributeAmount);
    const target = (myClan?.members ?? []).find((m) => Number(m.id) === userId);
    if (!target) {
      toast({ title: 'Escolha um membro do clã.', variant: 'warning' });
      return;
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      toast({ title: 'Informe uma quantidade válida.', variant: 'warning' });
      return;
    }
    if (
      !await confirmDialog(
        `Enviar ${amount.toLocaleString('pt-BR')} ${CURRENCY_LABELS[distributeCurrency]} do cofre para ${cachedPlayerLabel(target.username,target.id)}?`,
      )
    ) {
      return;
    }
    distributeMutation.mutate({ userId, currency: distributeCurrency, amount });
  }

  function openChatWith(state: ChatNavigationState) {
    setMemberActionsId(null);
    navigate('/chat', { state });
  }

  const postAnnouncementMutation = useMutation({
    mutationFn: () =>
      postClanAnnouncement(myClan!.id, announcementText.trim(), announcementPinned),
    onSuccess: async () => {
      setAnnouncementText('');
      setAnnouncementPinned(false);
      await invalidateClans();
      toast({ title: 'Aviso publicado no mural!', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao publicar aviso',
        description: err instanceof ApiError ? err.message : 'Tente novamente.',
        variant: 'destructive',
      });
    },
  });

  const prepareDisbandMutation = useMutation({
    mutationFn: ({ clanId, reason }: { clanId: number; reason: string }) => prepareDisbandClan(clanId, reason),
    onSuccess: (res, request) => {
      setDisbandPrepared({
        clanId: request.clanId,
        reason: request.reason,
        token: res.token,
        confirmation: res.confirmation,
        clanName: res.clanName,
      });
    },
    onError: (err) => {
      toast({
        title: 'Não foi possível preparar a dissolução',
        description: err instanceof ApiError ? err.message : 'Informe um motivo válido.',
        variant: 'destructive',
      });
    },
  });

  const confirmDisbandMutation = useMutation({
    mutationFn: () =>
      confirmDisbandClan(disbandPrepared!.clanId, disbandPrepared!.token, disbandConfirmInput.trim(), disbandPrepared!.reason),
    onSuccess: async () => {
      setDisbandOpen(false);
      setDisbandPrepared(null);
      setDisbandReason('');
      setDisbandConfirmInput('');
      setSettingsLoadedId(null);
      qc.setQueryData(queryKeys.clans.mine, { clan: null });
      await invalidateClans();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['clans', 'search'] }),
        qc.invalidateQueries({ queryKey: ['clans', 'detail'] }),
      ]);
      toast({ title: 'Clã desfeito permanentemente.', variant: 'success' });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 403) {
        setDisbandPrepared(null);
        setDisbandConfirmInput('');
      }
      toast({
        title: 'Erro ao desfazer clã',
        description: err instanceof ApiError ? err.message : 'Confira o texto de confirmação.',
        variant: 'destructive',
      });
    },
  });

  const rankingList = rankingQuery.data?.clans ?? [];
  const searchList = searchQuery.data?.clans ?? [];
  const fees = costQuery.data?.fees ?? {
    coins: costQuery.data?.coins ?? 25000,
    diamonds: costQuery.data?.diamonds ?? 250,
  };

  function renderClanRows(clans: ClanSummaryItem[], searchMode = false) {
    if (!clans.length) {
      return (
        <div className="clan-hub-empty">
          <strong>
            {searchMode ? 'Nenhum clã encontrado.' : 'Ainda não há clãs classificados.'}
          </strong>
          <p>
            {searchMode
              ? 'Tente outro nome, tag ou ID.'
              : 'Crie a primeira aliança e dispute pontos ranqueados.'}
          </p>
        </div>
      );
    }
    const showActionsCol = !myClan;
    return (
      <div className={`ca-ranking-table${showActionsCol ? ' has-actions' : ''}${searchMode ? ' is-search' : ''}`}>
        <div className="ca-ranking-head" aria-hidden="true">
          <span className="ca-col-pos">{searchMode ? 'ID' : 'POS.'}</span>
          <span className="ca-col-clan">CLÃ</span>
          <span className="ca-col-leader">LÍDER</span>
          <span className="ca-col-score">PONTUAÇÃO</span>
          <span className="ca-col-members">MEMBROS</span>
          {showActionsCol ? <span className="ca-col-actions">AÇÃO</span> : null}
        </div>
        <div className="ca-ranking-rows">
          {clans.map((c, idx) => {
            const rank = searchMode ? null : Number(c.rank ?? idx + 1);
            const topRank = rank && rank <= 3 ? rank : null;
            const canApply = !myClan && c.memberCount < c.capacity;
            const isOwnClan = Boolean(myClan && Number(c.id) === Number(myClan.id));
            return (
              <article
                key={c.id}
                className={`clan-hub-rank-row${topRank ? ` clan-hub-rank-top${topRank}` : ''}${isOwnClan ? ' is-self' : ''}`}
              >
                <span className="clan-hub-rank-position">
                  {topRank ? (
                    <span className={`ca-rank-medal ca-rank-medal--${topRank}`} title={`${topRank}º lugar`}>
                      <Medal size={16} aria-hidden="true" />
                      <span>{topRank}º</span>
                    </span>
                  ) : rank ? (
                    <span className="ca-rank-num">{rank}º</span>
                  ) : (
                    <span className="ca-rank-num">#{c.id}</span>
                  )}
                </span>
                <div className="clan-hub-rank-main">
                  <span className="clan-hub-rank-emblem" aria-hidden="true">
                    {c.logoUrl ? (
                      <img className="clan-custom-logo" src={c.logoUrl} alt="" loading="lazy" />
                    ) : (
                      <Shield size={19} aria-hidden="true" />
                    )}
                  </span>
                  <div className="clan-hub-rank-identity">
                    <div className="clan-hub-rank-title-line">
                      <button
                        type="button"
                        className="clan-hub-rank-name-button"
                        data-clan-preview={c.id}
                        title="Ver detalhes da aliança"
                        onClick={() => setPreviewClanId(Number(c.id))}
                      >
                        <strong>{c.name}</strong>
                      </button>
                      <span className="clan-hub-rank-tag">[{c.tag}]</span>
                      {isOwnClan ? <span className="clan-hub-rank-self-badge">Seu clã</span> : null}
                    </div>
                    <small className="clan-hub-rank-desc">
                      {c.description || 'Aliança de duelistas'}
                    </small>
                  </div>
                </div>
                <span className="clan-hub-rank-leader" title={c.leaderName || undefined}>
                  <Crown size={13} aria-hidden="true" />
                  <span>{<PlayerName name={c.leaderName || '—'} />}</span>
                </span>
                <strong className="clan-hub-rank-score">
                  <span>{Number(c.ratingPoints || 0).toLocaleString('pt-BR')}</span>
                  <small>SP</small>
                </strong>
                <span className="clan-hub-rank-members">
                  <Users size={13} aria-hidden="true" />
                  <span>
                    {c.memberCount}/{c.capacity}
                  </span>
                </span>
                {showActionsCol ? (
                  <div className="clan-hub-rank-actions">
                    {canApply ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-small"
                        disabled={applyMutation.isPending}
                        onClick={() => applyMutation.mutate(c.id)}
                      >
                        Solicitar
                      </button>
                    ) : c.memberCount >= c.capacity ? (
                      <span className="ca-rank-full-badge">Lotado</span>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <section
      className={`view active clans-view clan-hub-view clan-aaa${myClan ? ' has-clan' : ''}`}
      id="view-clans"
      data-clan-menu={menu}
      aria-label="Central de clãs do MetaDuel"
    >
      <div className="ca-hero-shell">
        <div
          className={`section-title-row clan-hub-title-row md-section-hero${hero.imageUrl ? ' has-cover' : ''}`}
        >
          {hero.imageUrl ? (
            <img
              className="md-section-cover-media"
              src={hero.imageUrl}
              data-focus={hero.imageFocus}
              alt=""
              aria-hidden="true"
              decoding="async"
            />
          ) : null}
          <div className="ca-hero-copy">
            <div className="eyebrow">
              <span className="eyebrow-line" />
              {hero.eyebrow || 'METADUEL · GUILD HALL'}
              <span className="eyebrow-line" />
            </div>
            <h1>
              {hero.titlePrefix != null ? `${hero.titlePrefix} ` : 'Central de '}
              <span>{hero.titleAccent || 'Clãs'}</span>
            </h1>
            <p className="hero-subtitle">
              {hero.description ||
                'Construa sua aliança, dispute pontos ranqueados e conquiste troféus nos torneios.'}
            </p>
          </div>
          <div className="title-glyph" aria-hidden="true">
            ⚜
          </div>
        </div>

        <aside className="clan-command-sidebar" aria-label="Navegação dos clãs">
          <h2>CLÃS</h2>
          <nav aria-label="Opções dos clãs">
            <button
              type="button"
              data-clan-menu="mine"
              className={menu === 'mine' ? 'is-selected' : undefined}
              aria-pressed={menu === 'mine'}
              onClick={() => setMenu('mine')}
            >
              <span className="ca-nav-icon" aria-hidden="true">
                <Shield size={17} />
              </span>
              Meu Clã
            </button>
            <button
              type="button"
              data-clan-menu="ranking"
              className={menu === 'ranking' ? 'is-selected' : undefined}
              aria-pressed={menu === 'ranking'}
              onClick={() => setMenu('ranking')}
            >
              <span className="ca-nav-icon" aria-hidden="true">
                <Trophy size={17} />
              </span>
              Ranking de Clãs
            </button>
            <button
              type="button"
              data-clan-menu="search"
              className={menu === 'search' ? 'is-selected' : undefined}
              aria-pressed={menu === 'search'}
              onClick={() => setMenu('search')}
            >
              <span className="ca-nav-icon" aria-hidden="true">
                <Search size={17} />
              </span>
              Buscar Clãs
            </button>
            {myClan && canReviewRequests ? (
              <button
                type="button"
                data-clan-menu="requests"
                className={menu === 'requests' ? 'is-selected' : undefined}
                aria-pressed={menu === 'requests'}
                onClick={() => setMenu('requests')}
              >
                <span className="ca-nav-icon" aria-hidden="true">
                  <Mail size={17} />
                </span>
                Solicitações{' '}
                {pendingRequests.length > 0 ? (
                  <b id="clan-command-request-count">{pendingRequests.length}</b>
                ) : null}
              </button>
            ) : null}
            {!myClan && !myClanQuery.isPending && !myClanQuery.isError ? (
              <button
                type="button"
                data-clan-menu="create"
                className={menu === 'create' ? 'is-selected' : undefined}
                aria-pressed={menu === 'create'}
                onClick={() => setMenu('create')}
              >
                <span className="ca-nav-icon" aria-hidden="true">
                  <Sparkles size={17} />
                </span>
                Criar Clã
              </button>
            ) : null}
          </nav>
          <div className="clan-command-sidebar-mark" aria-hidden="true">
            ◈
          </div>
        </aside>
      </div>

      <div className="clan-command-layout" id="clan-command-layout">
        <div className="clan-command-content">

          {menu === 'mine' && myClan ? (
            <section className="panel clan-my-panel" id="clan-my-panel" aria-label="Painel do meu clã">
              <div id="clan-detail-content">
                <div className="clan-command-hub">
                      <nav className="clan-command-tabs" aria-label="Áreas do clã">
                        {(
                          [
                            ['overview', <LayoutDashboard key="ov" size={16} />, 'Visão Geral'],
                            ['members', <Users key="mb" size={16} />, 'Membros'],
                            ['wars', <Swords key="wr" size={16} />, 'Guerra de Clãs'],
                            ['missions', <Sparkles key="ms" size={16} />, 'Missões'],
                            ['rewards', <Gift key="rw" size={16} />, 'Recompensas'],
                            ...(isLeader
                              ? ([['settings', <Settings key="st" size={16} />, 'Configurações']] as const)
                              : []),
                          ] as const
                        ).map(([key, icon, label]) => (
                          <button
                            key={key}
                            type="button"
                            className={subTab === key ? 'is-active' : undefined}
                            aria-pressed={subTab === key}
                            onClick={() => setSubTab(key)}
                          >
                            <span className="ca-subtab-icon" aria-hidden="true">
                              {icon}
                            </span>
                            {label}
                          </button>
                        ))}
                      </nav>
                  <header className="clan-command-hero">
                    {center?.bannerUrl ? (
                      <img
                        className="clan-command-background"
                        src={center.bannerUrl}
                        alt=""
                        aria-hidden="true"
                      />
                    ) : null}
                    <div className="clan-command-hero-shade" />
                    <div className="clan-command-hero-content">
                      <div className="clan-command-standard" aria-hidden="true">
                        <span>
                          {myClan.logoUrl ? (
                            <img className="clan-custom-logo" src={myClan.logoUrl} alt="" />
                          ) : (
                            myClan.emblem || '⚔'
                          )}
                        </span>
                      </div>
                      <div className="clan-command-identity">
                        <div className="clan-command-tag">
                          [{myClan.tag}] <span>CLÃ DE DUELISTAS</span>
                        </div>
                        <h2>{myClan.name}</h2>
                        <p>{myClan.description || 'Uma aliança em busca da glória na arena.'}</p>
                        <div className="clan-command-hero-facts">
                          <span><Crown size={14}/> Líder: <b>{<PlayerName name={myClan.members.find(m => m.id === myClan.leaderId)?.username || myClan.members.find(m => m.role === 'leader')?.username || '—'} userId={myClan.leaderId}/>}</b></span>
                          <span>
                            <Users size={14}/> Membros:{' '}
                            <b>
                              {myClan.memberCount}/{myClan.capacity}
                            </b>
                          </span>
                          <span>
                            <Trophy size={14}/> Pontos:{' '}
                            <b>{Number(myClan.ratingPoints || 0).toLocaleString('pt-BR')} SP</b>
                          </span>
                          {myClan.viewerRole ? (
                            <span>
                              ✦ Seu cargo:{' '}
                              <b>{ROLE_LABELS[myClan.viewerRole] || myClan.viewerRole}</b>
                            </span>
                          ) : null}
                        </div>
                      </div>
                      {center?.experience ? <div className="ca-xp"><span className="ca-level"><Shield size={18}/> Nível {center.experience.level}</span><div className="ca-xp-label"><span>EXP do clã</span><b>{center.experience.progressXP.toLocaleString('pt-BR')} / {center.experience.requiredXP.toLocaleString('pt-BR')}</b></div><progress aria-label="Experiência do clã" max={100} value={Math.max(0,Math.min(100,center.experience.percentage))}/><small>{center.experience.totalXP.toLocaleString('pt-BR')} XP total</small></div> : null}
                    </div>
                  </header>

                  <div className="clan-command-workspace">
                    <div className="clan-command-center-col">


                      <div className="clan-command-tab-content">
                        {subTab === 'overview' ? (
                          <section className="clan-command-overview">
                            <ClanTrophyShowcase
                              key={myClan.id}
                              trophies={myClan.trophies ?? []}
                              onManageRewards={() => setSubTab('rewards')}
                            />
                            <ClanOverviewAAA
                              clan={myClan}
                              center={center}
                              ranking={rankingList}
                              centerPending={clanCenterQuery.isPending}
                              centerError={clanCenterQuery.isError}
                              viewerId={sessionUser?.id}
                              claimPending={claimMissionMutation.isPending}
                              onClaim={(key) => claimMissionMutation.mutate(key)}
                              onMembers={() => setSubTab('members')}
                              onWars={() => setSubTab('wars')}
                              onMissions={() => setSubTab('missions')}
                              onRewards={() => setSubTab('rewards')}
                              onMember={setMemberActionsId}
                              onChat={() => navigate('/chat', { state: { channel: 'clan' } })}
                            />
                            <article className="clan-command-card ca-announcements-card">
                              <header>
                                <h3 className="ca-card-title-inline">
                                  <Megaphone size={17} aria-hidden="true" /> Mural de Avisos
                                </h3>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-small"
                                  onClick={() => navigate('/chat', { state: { channel: 'clan' } })}
                                >
                                  Abrir Chat do Clã
                                </button>
                              </header>
                              {canAnnounce ? (
                                <form
                                  className="flex flex-wrap items-center gap-2 mb-3"
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    if (announcementText.trim()) postAnnouncementMutation.mutate();
                                  }}
                                >
                                  <input
                                    className="form-control flex-1"
                                    maxLength={400}
                                    placeholder="Publicar aviso no mural do clã..."
                                    value={announcementText}
                                    onChange={(e) => setAnnouncementText(e.target.value)}
                                  />
                                  <label className="clan-command-checkbox flex items-center gap-1 text-sm">
                                    <input
                                      type="checkbox"
                                      checked={announcementPinned}
                                      onChange={(e) => setAnnouncementPinned(e.target.checked)}
                                    />
                                    Fixar
                                  </label>
                                  <button
                                    type="submit"
                                    className="btn btn-primary btn-small"
                                    disabled={
                                      !announcementText.trim() ||
                                      postAnnouncementMutation.isPending
                                    }
                                  >
                                    Publicar
                                  </button>
                                </form>
                              ) : null}
                              {(center?.announcements ?? []).length === 0 ? (
                                <p className="clan-command-empty">
                                  Nenhum aviso publicado ainda no mural do clã.
                                </p>
                              ) : (
                                <div className="flex flex-col gap-2">
                                  {(center?.announcements ?? []).map((a) => (
                                    <div
                                      key={a.id}
                                      className="flex items-start gap-2 p-2 rounded bg-black/25 text-sm"
                                      data-clan-announcement={a.id}
                                    >
                                      <div className="flex-1">
                                        {a.pinned ? (
                                          <span title="Fixado" aria-label="Fixado">
                                            📌{' '}
                                          </span>
                                        ) : null}
                                        <strong>{<PlayerName name={a.username || 'Liderança'}/>}:</strong> {a.message}
                                      </div>
                                      {canAnnounce ? (
                                        <button
                                          type="button"
                                          className="btn btn-outline btn-small"
                                          title="Remover aviso"
                                          aria-label="Remover aviso"
                                          disabled={deleteAnnouncementMutation.isPending}
                                          onClick={async () => {
                                            if (await confirmDialog('Excluir este aviso do mural?')) {
                                              deleteAnnouncementMutation.mutate(a.id);
                                            }
                                          }}
                                        >
                                          ✕
                                        </button>
                                      ) : null}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </article>

                            {!isLeader ? (
                              <div className="mt-3">
                                <button
                                  type="button"
                                  className="btn btn-outline btn-small"
                                  disabled={leaveMutation.isPending}
                                  onClick={async () => {
                                    if (await confirmDialog(`Deseja realmente sair de ${myClan.name}?`)) {
                                      leaveMutation.mutate();
                                    }
                                  }}
                                >
                                  Sair do clã
                                </button>
                              </div>
                            ) : null}
                          </section>
                        ) : null}

                        {subTab === 'members' ? (
                          <section className="clan-command-members-page">
                            <section className="clan-hub-surface clan-hub-members-section">
                              <div className="clan-hub-panel-heading">
                                <div>
                                  <div className="eyebrow">COMPETIÇÃO INTERNA / SCORE POINTS</div>
                                  <h3>Ranking de membros</h3>
                                </div>
                                <span>{(myClan.members ?? []).length} duelistas</span>
                              </div>
                              <div className="clan-hub-member-table-scroll">
                                <div className="clan-hub-member-head">
                                  <span>POS.</span>
                                  <span>MEMBRO (AVATAR + NOME)</span>
                                  <span>PONTOS (SP)</span>
                                  <span>CARGO</span>
                                </div>
                                <div className="clan-hub-member-list">
                                  {(myClan.members ?? []).map((m, i) => {
                                    const isSelf = Number(m.id) === Number(sessionUser?.id);
                                    const canEditMember =
                                      canManageRoles && !isSelf && m.role !== 'leader';
                                    return (
                                      <div key={m.id} className="clan-hub-member-row">
                                        <span className="clan-hub-member-pos">{i + 1}º</span>
                                        <span className="clan-hub-member-name">
                                          <button
                                            type="button"
                                            className="clan-member-name-button"
                                            data-clan-member-options={m.id}
                                            title="Abrir ações deste integrante"
                                            onClick={() => setMemberActionsId(Number(m.id))}
                                          >
                                            <strong>{<PlayerName name={m.username} userId={m.id}/>}</strong>{' '}
                                            <span aria-hidden="true">▾</span>
                                          </button>
                                          {isSelf ? <small> (você)</small> : null}
                                        </span>
                                        <strong>
                                          {Number(m.earnedPoints || m.rating || 0).toLocaleString(
                                            'pt-BR',
                                          )}{' '}
                                          SP
                                        </strong>
                                        <span className="flex items-center gap-2">
                                          {canEditMember ? (
                                            <>
                                              <select
                                                className="form-control"
                                                style={{ width: 'auto', padding: '2px 6px' }}
                                                value={m.role}
                                                disabled={roleMutation.isPending}
                                                onChange={(e) =>
                                                  roleMutation.mutate({
                                                    userId: m.id,
                                                    role: e.target.value,
                                                  })
                                                }
                                              >
                                                <option value="vice_leader">Vice-líder</option>
                                                <option value="officer">Administrador</option>
                                                <option value="member">Membro</option>
                                                <option value="recruit">Recruta</option>
                                              </select>
                                              <button
                                                type="button"
                                                className="btn btn-outline btn-small"
                                                disabled={kickMutation.isPending}
                                                onClick={async () => {
                                                  if (
                                                    await confirmDialog(
                                                      `Remover ${cachedPlayerLabel(m.username,m.id)} do clã?`,
                                                    )
                                                  ) {
                                                    kickMutation.mutate(m.id);
                                                  }
                                                }}
                                              >
                                                Expulsar
                                              </button>
                                            </>
                                          ) : (
                                            ROLE_LABELS[m.role] || m.role
                                          )}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </section>
                          </section>
                        ) : null}

                        {subTab === 'wars' ? (
                          <section className="clan-command-wars-page">
                            <article className="clan-command-card">
                              <header>
                                <h3>⚔ Guerra de Clãs</h3>
                                <small>Duração: 72h após aceitação</small>
                              </header>
                              <p className="text-sm opacity-80 mb-3">
                                As vitórias ranqueadas de qualquer membro contam 1 ponto para seu
                                clã durante a guerra. A liderança adversária precisa aceitar o
                                desafio em até 48 horas.
                              </p>
                              {canWar && !openWar ? (
                                <form
                                  id="clan-war-create-form"
                                  className="flex flex-wrap items-end gap-2 mb-3"
                                  onSubmit={async (e) => {
                                    e.preventDefault();
                                    const rival = Number(warRivalId);
                                    if (!rival) return;
                                    if (
                                      await confirmDialog(
                                        'Enviar desafio para uma Guerra de Clãs de 72 horas?',
                                      )
                                    ) {
                                      warChallengeMutation.mutate(rival);
                                    }
                                  }}
                                >
                                  <label className="flex-1">
                                    <span>Desafiar outro clã</span>
                                    <select
                                      id="clan-war-rival"
                                      className="form-control"
                                      required
                                      value={warRivalId}
                                      onChange={(e) => setWarRivalId(e.target.value)}
                                    >
                                      <option value="">
                                        {rankingQuery.isPending
                                          ? 'Carregando clãs…'
                                          : 'Selecione um rival'}
                                      </option>
                                      {rankingList
                                        .filter((c) => Number(c.id) !== Number(myClan.id))
                                        .map((c) => (
                                          <option key={c.id} value={c.id}>
                                            [{c.tag}] {c.name}
                                          </option>
                                        ))}
                                    </select>
                                  </label>
                                  <button
                                    type="submit"
                                    className="btn btn-primary"
                                    disabled={!warRivalId || warChallengeMutation.isPending}
                                  >
                                    Enviar desafio
                                  </button>
                                </form>
                              ) : null}
                              {openWar && !canWar ? (
                                <p className="text-sm mb-3">
                                  Guerra em andamento ou aguardando resposta da liderança.
                                </p>
                              ) : null}
                              {wars.length === 0 ? (
                                <p className="clan-command-empty">
                                  Nenhuma guerra registrada. Desafie outro clã para começar.
                                </p>
                              ) : (
                                <div className="clan-command-war-list flex flex-col gap-2">
                                  {wars.map((w) => {
                                    const isDefender = Number(w.defenderId) === Number(myClan.id);
                                    return (
                                      <article
                                        key={w.id}
                                        className="clan-command-war flex flex-wrap items-center justify-between gap-3 p-3 rounded bg-black/25"
                                        data-clan-war={w.id}
                                      >
                                        <div>
                                          <strong>
                                            [{w.challengerTag}] {w.challengerName} <span>×</span> [
                                            {w.defenderTag}] {w.defenderName}
                                          </strong>
                                          <small className="block opacity-80">
                                            {WAR_STATUS_LABELS[w.status] ?? w.status}
                                            {w.status === 'completed'
                                              ? w.winnerId === null
                                                ? ' · Empate'
                                                : Number(w.winnerId) === Number(myClan.id)
                                                  ? ' · Vitória do seu clã'
                                                  : ' · Derrota do seu clã'
                                              : ''}
                                          </small>
                                          {w.status === 'active' && w.endsAt ? (
                                            <time className="block text-xs opacity-70">
                                              Término: {new Date(w.endsAt).toLocaleString('pt-BR')}
                                            </time>
                                          ) : null}
                                        </div>
                                        <b>
                                          {w.challengerScore} : {w.defenderScore}
                                        </b>
                                        {canWar && w.status === 'pending' ? (
                                          isDefender ? (
                                            <div className="flex gap-2">
                                              <button
                                                type="button"
                                                className="btn btn-primary btn-small"
                                                disabled={warRespondMutation.isPending}
                                                onClick={() =>
                                                  warRespondMutation.mutate({
                                                    warId: w.id,
                                                    decision: 'accept',
                                                  })
                                                }
                                              >
                                                Aceitar
                                              </button>
                                              <button
                                                type="button"
                                                className="btn btn-outline btn-small"
                                                disabled={warRespondMutation.isPending}
                                                onClick={() =>
                                                  warRespondMutation.mutate({
                                                    warId: w.id,
                                                    decision: 'decline',
                                                  })
                                                }
                                              >
                                                Recusar
                                              </button>
                                            </div>
                                          ) : (
                                            <button
                                              type="button"
                                              className="btn btn-outline btn-small"
                                              disabled={warRespondMutation.isPending}
                                              onClick={() =>
                                                warRespondMutation.mutate({
                                                  warId: w.id,
                                                  decision: 'cancel',
                                                })
                                              }
                                            >
                                              Cancelar convite
                                            </button>
                                          )
                                        ) : null}
                                      </article>
                                    );
                                  })}
                                </div>
                              )}
                            </article>
                          </section>
                        ) : null}

                        {subTab === 'missions' ? (
                          <section className="clan-command-overview">
                            <article className="clan-command-card">
                              <header>
                                <h3>✦ Missões Semanais do Clã</h3>
                              </header>
                              {(center?.missions ?? []).length === 0 ? (
                                <p className="clan-command-empty">
                                  Nenhuma missão coletiva ativa nesta semana.
                                </p>
                              ) : (
                                <div className="flex flex-col gap-2">
                                  {(center?.missions ?? []).map((ms) => (
                                    <div
                                      key={ms.key}
                                      className="flex items-center justify-between gap-3 p-3 rounded bg-black/25"
                                    >
                                      <div>
                                        <strong>{ms.title}</strong>
                                        <p className="text-xs opacity-80">
                                          {ms.description} · Progresso: {ms.progress}/{ms.target} ·
                                          Prêmio: ◈ {ms.rewardCoins.toLocaleString('pt-BR')} Ouro
                                        </p>
                                      </div>
                                      <button
                                        type="button"
                                        className="btn btn-primary btn-small"
                                        disabled={
                                          !ms.claimable ||
                                          ms.claimed ||
                                          claimMissionMutation.isPending
                                        }
                                        onClick={() => claimMissionMutation.mutate(ms.key)}
                                      >
                                        {ms.claimed
                                          ? 'Resgatada ✓'
                                          : ms.claimable
                                            ? 'Resgatar ✦'
                                            : 'Em andamento'}
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </article>
                          </section>
                        ) : null}

                        {subTab === 'rewards' ? (
                          <section className="clan-command-overview">
                            <article className="clan-command-card">
                              <header>
                                <h3 className="ca-card-title-inline">
                                  <Wallet size={18} aria-hidden="true" /> Cofre e Recompensas do Clã
                                </h3>
                              </header>
                              {myClan.vault ? (
                                <div className="ca-rewards-vault-grid">
                                  <div className="ca-rewards-vault-stat is-gold">
                                    <img src="/assets/game-icons/ouro.webp" alt="Ouro" />
                                    <div>
                                      <small>OURO</small>
                                      <b>{myClan.vault.coins.toLocaleString('pt-BR')}</b>
                                    </div>
                                  </div>
                                  <div className="ca-rewards-vault-stat is-diamonds">
                                    <img src="/assets/game-icons/diamantes.webp" alt="Diamantes" />
                                    <div>
                                      <small>DIAMANTES</small>
                                      <b>{myClan.vault.diamonds.toLocaleString('pt-BR')}</b>
                                    </div>
                                  </div>
                                  <div className="ca-rewards-vault-stat is-chips">
                                    <img src="/assets/game-icons/chips.webp" alt="Chips de Torneio" />
                                    <div>
                                      <small>CHIPS DE TORNEIO</small>
                                      <b>{myClan.vault.tournamentChips.toLocaleString('pt-BR')}</b>
                                    </div>
                                  </div>
                                </div>
                              ) : null}
                              <p className="text-xs opacity-80 mb-3">
                                Ouro ranqueado e Chips de prêmios geram bônus de 10% no cofre sem
                                descontar do jogador. Diamantes entram somente por doação
                                voluntária.
                              </p>
                              <form
                                id="clan-donate-form"
                                className="flex flex-wrap items-end gap-2"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  submitDonation();
                                }}
                              >
                                <label>
                                  <span>Doar Diamantes do meu saldo</span>
                                  <input
                                    id="clan-donate-amount"
                                    className="form-control"
                                    type="number"
                                    min={1}
                                    max={100000000}
                                    step={1}
                                    required
                                    value={donateAmount}
                                    onChange={(e) => setDonateAmount(e.target.value)}
                                  />
                                </label>
                                <button
                                  type="submit"
                                  className="btn btn-primary"
                                  disabled={donateMutation.isPending}
                                >
                                  Doar ao cofre
                                </button>
                              </form>
                            </article>

                            {canDistribute ? (
                              <article className="clan-command-card">
                                <header>
                                  <h3>Distribuir recompensas</h3>
                                </header>
                                <p className="text-xs opacity-80 mb-2">
                                  Somente líder e vice-líder podem distribuir recursos do cofre aos
                                  membros.
                                </p>
                                <form
                                  id="clan-distribute-form"
                                  className="flex flex-wrap items-end gap-2"
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    submitDistribution();
                                  }}
                                >
                                  <label>
                                    <span>Membro</span>
                                    <select
                                      id="clan-distribute-user"
                                      className="form-control"
                                      required
                                      value={distributeUserId}
                                      onChange={(e) => setDistributeUserId(e.target.value)}
                                    >
                                      <option value="">Selecione</option>
                                      {(myClan.members ?? []).map((m) => (
                                        <option key={m.id} value={m.id}>
                                          {<PlayerName name={m.username} userId={m.id}/>} · {ROLE_LABELS[m.role] || m.role}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                  <label>
                                    <span>Recurso</span>
                                    <select
                                      id="clan-distribute-currency"
                                      className="form-control"
                                      value={distributeCurrency}
                                      onChange={(e) =>
                                        setDistributeCurrency(e.target.value as ClanCurrency)
                                      }
                                    >
                                      <option value="coins">Ouro</option>
                                      <option value="diamonds">Diamantes</option>
                                      <option value="tournament_chips">Chips de Torneio</option>
                                    </select>
                                  </label>
                                  <label>
                                    <span>Quantidade</span>
                                    <input
                                      id="clan-distribute-amount"
                                      className="form-control"
                                      type="number"
                                      min={1}
                                      step={1}
                                      required
                                      value={distributeAmount}
                                      onChange={(e) => setDistributeAmount(e.target.value)}
                                    />
                                  </label>
                                  <button
                                    type="submit"
                                    className="btn btn-primary"
                                    disabled={distributeMutation.isPending}
                                  >
                                    Distribuir ↗
                                  </button>
                                </form>
                                {(myClan.vaultHistory ?? []).length > 0 ? (
                                  <details className="clan-vault-history mt-3">
                                    <summary>Histórico das operações do cofre</summary>
                                    <div className="flex flex-col gap-1 mt-2 text-sm">
                                      {(myClan.vaultHistory ?? []).map((h) => (
                                        <div key={h.id} className="flex justify-between gap-2">
                                          <span>
                                            {h.note || h.type}
                                            {h.targetUsername ? <> → <PlayerName name={h.targetUsername} userId={h.targetUserId}/></> : ''}
                                          </span>
                                          <b>
                                            {CURRENCY_SYMBOLS[h.currency] ?? '•'}{' '}
                                            {Number(h.amount).toLocaleString('pt-BR')}
                                          </b>
                                        </div>
                                      ))}
                                    </div>
                                  </details>
                                ) : null}
                              </article>
                            ) : null}
                          </section>
                        ) : null}

                        {subTab === 'settings' && isLeader ? (
                          <section className="clan-command-overview">
                            <article className="clan-command-card">
                              <header>
                                <h3>⚙ Configurações do Clã</h3>
                              </header>
                              <form
                                className="flex flex-col gap-3"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  saveSettingsMutation.mutate();
                                }}
                              >
                                <label>
                                  <span>Nome do clã</span>
                                  <input
                                    className="form-control"
                                    minLength={3}
                                    maxLength={32}
                                    required
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                  />
                                </label>
                                <label>
                                  <span>Tag (2 a 6 letras/números)</span>
                                  <input
                                    className="form-control"
                                    minLength={2}
                                    maxLength={6}
                                    required
                                    value={editTag}
                                    onChange={(e) => setEditTag(e.target.value.toUpperCase())}
                                  />
                                </label>
                                <label>
                                  <span>Emblema</span>
                                  <input
                                    className="form-control"
                                    maxLength={12}
                                    value={editEmblem}
                                    onChange={(e) => setEditEmblem(e.target.value)}
                                  />
                                </label>
                                <label>
                                  <span>Descrição</span>
                                  <textarea
                                    className="form-control"
                                    maxLength={500}
                                    rows={3}
                                    value={editDesc}
                                    onChange={(e) => setEditDesc(e.target.value)}
                                  />
                                </label>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="submit"
                                    className="btn btn-primary"
                                    disabled={saveSettingsMutation.isPending}
                                  >
                                    Salvar alterações
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-outline"
                                    onClick={() => {
                                      setDisbandPrepared(null);
                                      setDisbandReason('');
                                      setDisbandConfirmInput('');
                                      setDisbandOpen(true);
                                    }}
                                  >
                                    Desfazer clã
                                  </button>
                                </div>
                              </form>
                            </article>

                            <article className="clan-command-card">
                              <header>
                                <h3>🖼 Banner e logo</h3>
                                <small>PNG, JPG ou WebP · até 2 MB</small>
                              </header>
                              <form
                                id="clan-banner-form"
                                className="flex flex-wrap items-end gap-2 mb-3"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  submitImage(bannerFile, bannerMutation.mutate);
                                }}
                              >
                                <label className="flex-1">
                                  <span>Banner personalizado do clã</span>
                                  <input
                                    key={bannerInputKey}
                                    id="clan-banner-file"
                                    className="form-control"
                                    type="file"
                                    accept={IMAGE_ACCEPT}
                                    required
                                    onChange={(e) => setBannerFile(e.target.files?.[0] ?? null)}
                                  />
                                </label>
                                <button
                                  type="submit"
                                  className="btn btn-primary"
                                  disabled={!bannerFile || bannerMutation.isPending}
                                >
                                  {bannerMutation.isPending ? 'Enviando…' : 'Atualizar banner'}
                                </button>
                              </form>
                              <form
                                id="clan-logo-form"
                                className="flex flex-wrap items-end gap-2"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  submitImage(logoFile, logoMutation.mutate);
                                }}
                              >
                                <label className="flex-1">
                                  <span>Logo personalizada</span>
                                  <input
                                    key={logoInputKey}
                                    id="clan-logo-file"
                                    className="form-control"
                                    type="file"
                                    accept={IMAGE_ACCEPT}
                                    required
                                    onChange={(e) => setLogoFile(e.target.files?.[0] ?? null)}
                                  />
                                </label>
                                <button
                                  type="submit"
                                  className="btn btn-primary"
                                  disabled={!logoFile || logoMutation.isPending}
                                >
                                  {logoMutation.isPending ? 'Enviando…' : 'Enviar logo do clã'}
                                </button>
                              </form>
                            </article>
                          </section>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          ) : menu === 'mine' && !myClan ? (
            <section className="panel clan-hub-surface ca-guest-empty">
              <div className="clan-hub-empty">
                <div className="ca-empty-crest" aria-hidden="true">
                  <Shield size={34} />
                </div>
                <strong>
                  {myClanQuery.isPending
                    ? 'Carregando seu clã…'
                    : myClanQuery.isError
                      ? 'Não foi possível carregar seu clã.'
                      : 'Você ainda não pertence a um clã.'}
                </strong>
                <p>
                  Explore o ranking, busque uma aliança para solicitar entrada ou funde seu próprio
                  clã!
                </p>
                <div className="flex flex-wrap justify-center gap-2 mt-4">
                  {!myClanQuery.isPending && !myClanQuery.isError ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setMenu('create')}
                    >
                      <Sparkles size={15} aria-hidden="true" /> Criar Clã
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setMenu('ranking')}
                  >
                    <Trophy size={15} aria-hidden="true" /> Ver Ranking
                  </button>
                </div>
              </div>
            </section>
          ) : null}

          {menu === 'ranking' ? (
            <section className="panel clan-hub-surface ca-ranking-surface">
              <div className="clan-hub-panel-heading">
                <div>
                  <div className="eyebrow">ALIANÇAS RANQUEADAS</div>
                  <h3>Ranking de Clãs</h3>
                  <p className="ca-ranking-subtitle">
                    Classificação oficial das alianças por pontuação competitiva (SP). Clique em um
                    clã para inspecionar membros e troféus.
                  </p>
                </div>
                <span className="ca-count-pill">
                  <Trophy size={14} aria-hidden="true" />
                  {rankingList.length} {rankingList.length === 1 ? 'clã' : 'clãs'}
                </span>
              </div>
              <div className="clan-hub-rank-list">
                {rankingQuery.isPending ? (
                  <div className="clan-hub-empty">
                    <strong>Carregando ranking de clãs…</strong>
                  </div>
                ) : rankingQuery.isError ? (
                  <div className="clan-hub-empty">
                    <strong>Não foi possível carregar o ranking.</strong>
                    <p>Tente atualizar a página em instantes.</p>
                  </div>
                ) : (
                  renderClanRows(rankingList, false)
                )}
              </div>
            </section>
          ) : null}

          {menu === 'search' ? (
            <section className="panel clan-hub-surface ca-search-surface">
              <div className="clan-hub-panel-heading">
                <div>
                  <div className="eyebrow">DESCOBRIR ALIANÇAS</div>
                  <h3>Buscar Clãs</h3>
                  <p className="ca-ranking-subtitle">
                    Pesquise pelo nome ou tag de qualquer clã para consultar detalhes ou solicitar
                    entrada.
                  </p>
                </div>
              </div>
              <form
                className="search-form ca-search-form mb-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  setAppliedSearch(searchInput.trim());
                }}
              >
                <label className="search-input-wrap">
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="Buscar por nome ou tag do clã..."
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                  />
                </label>
                <button type="submit" className="btn btn-primary">
                  Buscar ↗
                </button>
              </form>
              <div className="clan-hub-rank-list">
                {appliedSearch.length < 2 ? (
                  <p className="clan-command-empty">
                    Digite pelo menos 2 caracteres para pesquisar clãs.
                  </p>
                ) : searchQuery.isPending ? (
                  <p className="clan-command-empty">Buscando clãs…</p>
                ) : (
                  renderClanRows(searchList, true)
                )}
              </div>
            </section>
          ) : null}

          {menu === 'requests' && myClan && canReviewRequests ? (
            <section className="panel clan-hub-surface" id="clan-command-inbox">
              <div className="clan-hub-panel-heading">
                <div>
                  <div className="eyebrow">RECRUTAMENTO · CAIXA DE ENTRADA</div>
                  <h3>Solicitações pendentes</h3>
                </div>
                <span>{pendingRequests.length} pendente(s)</span>
              </div>
              {pendingRequests.length === 0 ? (
                <div className="clan-hub-empty">
                  <strong>Nenhuma solicitação pendente no momento.</strong>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {pendingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-3 p-3 rounded bg-black/25"
                    >
                      <div>
                        <strong>{<PlayerName name={req.username} userId={req.userId}/>}</strong>
                        {req.message ? <p className="text-xs opacity-80">{req.message}</p> : null}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className="btn btn-primary btn-small"
                          disabled={requestDecisionMutation.isPending}
                          onClick={() =>
                            requestDecisionMutation.mutate({
                              requestId: req.id,
                              decision: 'accept',
                            })
                          }
                        >
                          Aceitar ✓
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-small"
                          disabled={requestDecisionMutation.isPending}
                          onClick={() =>
                            requestDecisionMutation.mutate({
                              requestId: req.id,
                              decision: 'reject',
                            })
                          }
                        >
                          Recusar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : null}

          {menu === 'create' && !myClan && !myClanQuery.isPending && !myClanQuery.isError ? (
            <section className="panel clan-hub-surface" id="clan-create-panel">
              <div className="clan-hub-panel-heading">
                <div>
                  <div className="eyebrow">FUNDAÇÃO DE ALIANÇA</div>
                  <h3>Criar novo Clã</h3>
                </div>
              </div>
              <form
                id="clan-create-form"
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  createClanMutation.mutate();
                }}
              >
                <label>
                  <span>Nome do clã (3 a 32 caracteres)</span>
                  <input
                    className="form-control"
                    minLength={3}
                    maxLength={32}
                    required
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder="Ex: Guardiões do Milênio"
                  />
                </label>
                <label>
                  <span>Tag (2 a 6 letras ou números)</span>
                  <input
                    className="form-control"
                    minLength={2}
                    maxLength={6}
                    pattern="[A-Za-z0-9]{2,6}"
                    required
                    value={createTag}
                    onChange={(e) => setCreateTag(e.target.value.toUpperCase())}
                    placeholder="Ex: GDM"
                  />
                </label>
                <label>
                  <span>Emblema</span>
                  <input
                    className="form-control"
                    maxLength={12}
                    value={createEmblem}
                    onChange={(e) => setCreateEmblem(e.target.value)}
                  />
                </label>
                <label>
                  <span>Descrição</span>
                  <textarea
                    className="form-control"
                    maxLength={500}
                    rows={3}
                    value={createDesc}
                    onChange={(e) => setCreateDesc(e.target.value)}
                    placeholder="Fale sobre o propósito do seu clã..."
                  />
                </label>
                <label>
                  <span>Taxa de fundação</span>
                  <select
                    className="form-control"
                    value={createCurrency}
                    onChange={(e) => setCreateCurrency(e.target.value as 'coins' | 'diamonds')}
                  >
                    <option value="coins">
                      ◈ {Number(fees.coins).toLocaleString('pt-BR')} Ouro
                    </option>
                    <option value="diamonds">
                      ◆ {Number(fees.diamonds).toLocaleString('pt-BR')} Diamantes
                    </option>
                  </select>
                </label>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={createClanMutation.isPending}
                >
                  {createClanMutation.isPending ? 'Fundando clã…' : 'Fundar Clã ✦'}
                </button>
              </form>
            </section>
          ) : null}
        </div>
      </div>

      {memberActionsTarget && myClan ? (
        <div
          className="modal-backdrop"
          id="clan-member-actions-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clan-member-actions-name"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMemberActionsId(null);
          }}
        >
          <div className="modal-card panel" style={{ maxWidth: 400, width: '92vw' }}>
            <button
              type="button"
              className="modal-close"
              aria-label="Fechar opções"
              onClick={() => setMemberActionsId(null)}
            >
              ×
            </button>
            <h3 id="clan-member-actions-name">{<PlayerName name={memberActionsTarget.username} userId={memberActionsTarget.id}/>}</h3>
            <small>{ROLE_LABELS[memberActionsTarget.role] || memberActionsTarget.role}</small>
            <div className="flex flex-col gap-2 mt-3" id="clan-member-actions-buttons">
              {(() => {
                const self = Number(memberActionsTarget.id) === Number(sessionUser?.id);
                const target = {
                  id: Number(memberActionsTarget.id),
                  username: memberActionsTarget.username,
                };
                return (
                  <>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => {
                        setMemberActionsId(null);
                        navigate(`/perfil/${target.id}`);
                      }}
                    >
                      👤 Ver perfil
                    </button>
                    {!self ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => openChatWith({ privateUser: target })}
                        >
                          ✉ Mensagem privada
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => openChatWith({ challengeUser: target })}
                        >
                          ⚔ Desafiar para duelo
                        </button>
                      </>
                    ) : null}
                    {canManageRoles && !self && memberActionsTarget.role !== 'leader' ? (
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => {
                          setMemberActionsId(null);
                          setSubTab('members');
                        }}
                      >
                        ⚙ Gerenciar cargo
                      </button>
                    ) : null}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      ) : null}

      {previewClanId !== null ? (
        <div
          className="modal-backdrop"
          id="clan-preview-dialog"
          role="dialog"
          aria-modal="true"
          aria-label="Detalhes do clã"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewClanId(null);
          }}
        >
          <div className="modal-card panel" style={{ maxWidth: 520, width: '92vw' }}>
            <button
              type="button"
              className="modal-close"
              aria-label="Fechar detalhes"
              onClick={() => setPreviewClanId(null)}
            >
              ×
            </button>
            <div className="eyebrow">DETALHES DA ALIANÇA</div>
            {previewQuery.isPending ? (
              <p className="clan-command-empty">Carregando clã…</p>
            ) : previewQuery.isError || !previewQuery.data?.clan ? (
              <p className="clan-command-empty">
                {errorMessage(previewQuery.error, 'Não foi possível carregar este clã.')}
              </p>
            ) : (
              (() => {
                const c = previewQuery.data.clan;
                const canApplyHere = !myClan && c.memberCount < c.capacity;
                return (
                  <div id="clan-preview-content">
                    <div className="clan-hub-preview-title flex items-center gap-3 mt-2">
                      <span className="clan-hub-large-emblem" aria-hidden="true">
                        {c.logoUrl ? (
                          <img className="clan-custom-logo" src={c.logoUrl} alt="" />
                        ) : (
                          c.emblem || '⚔'
                        )}
                      </span>
                      <div>
                        <div className="eyebrow">[{c.tag}] · ALIANÇA</div>
                        <h3>{c.name}</h3>
                        <p className="text-sm">{c.description || 'Clã de duelistas da arena.'}</p>
                      </div>
                    </div>
                    <div className="clan-hub-preview-stats flex gap-4 my-3 text-sm">
                      <div>
                        <small>MEMBROS</small>{' '}
                        <strong>
                          {c.memberCount}/{c.capacity}
                        </strong>
                      </div>
                      <div>
                        <small>PONTOS</small>{' '}
                        <strong>{Number(c.ratingPoints || 0).toLocaleString('pt-BR')} SP</strong>
                      </div>
                      <div>
                        <small>TROFÉUS</small> <strong>{(c.trophies ?? []).length}</strong>
                      </div>
                    </div>
                    <div className="clan-hub-preview-members">
                      <h4>Duelistas do clã</h4>
                      <div className="flex flex-col gap-1 mt-1">
                        {(c.members ?? []).slice(0, 8).map((m) => (
                          <span key={m.id} className="flex items-center gap-2 text-sm">
                            <button
                              type="button"
                              className="clan-member-name-button"
                              onClick={() => {
                                setPreviewClanId(null);
                                navigate(`/perfil/${m.id}`);
                              }}
                            >
                              {<PlayerName name={m.username} userId={m.id}/>}
                            </button>
                            <small>{ROLE_LABELS[m.role] || m.role}</small>
                          </span>
                        ))}
                      </div>
                    </div>
                    <ClanTrophyShowcase key={c.id} trophies={c.trophies ?? []}/>
                    {canApplyHere ? (
                      <button
                        type="button"
                        className="btn btn-primary mt-3"
                        disabled={applyMutation.isPending}
                        onClick={() => applyMutation.mutate(c.id)}
                      >
                        Solicitar entrada neste clã
                      </button>
                    ) : null}
                  </div>
                );
              })()
            )}
          </div>
        </div>
      ) : null}

      {disbandOpen && myClan ? (
        <div
          className="modal-backdrop"
          id="clan-disband-dialog"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !prepareDisbandMutation.isPending && !confirmDisbandMutation.isPending) setDisbandOpen(false);
          }}
        >
          <div className="modal-card panel" style={{ maxWidth: 480, width: '92vw' }}>
            <button
              type="button"
              className="modal-close"
              aria-label="Fechar"
              disabled={prepareDisbandMutation.isPending || confirmDisbandMutation.isPending}
              onClick={() => setDisbandOpen(false)}
            >
              ×
            </button>
            <div className="eyebrow">AÇÃO IRREVERSÍVEL</div>
            <h3>Desfazer {myClan.name}</h3>
            <p className="text-sm">O clã, seus membros vinculados, cofre, conquistas coletivas e histórico serão removidos. As contas e coleções individuais permanecem. Não há reembolso dos recursos do clã.</p>
            {!disbandPrepared ? (
              <form
                className="flex flex-col gap-3 mt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!prepareDisbandMutation.isPending) prepareDisbandMutation.mutate({ clanId: myClan.id, reason: disbandReason.trim() });
                }}
              >
                <label>
                  <span>Motivo (15 a 500 caracteres)</span>
                  <textarea
                    className="form-control"
                    minLength={15}
                    maxLength={500}
                    required
                    rows={3}
                    disabled={prepareDisbandMutation.isPending}
                    value={disbandReason}
                    onChange={(e) => setDisbandReason(e.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={prepareDisbandMutation.isPending}
                >
                  Continuar para confirmação final →
                </button>
              </form>
            ) : (
              <form
                className="flex flex-col gap-3 mt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!confirmDisbandMutation.isPending && disbandPrepared.clanId === myClan.id && disbandConfirmInput.trim() === disbandPrepared.confirmation) confirmDisbandMutation.mutate();
                }}
              >
                <p className="text-sm">
                  Para confirmar a exclusão permanente de <strong>{disbandPrepared.clanName}</strong>
                  , digite exatamente: <code>{disbandPrepared.confirmation}</code>
                </p>
                <input
                  className="form-control"
                  required
                  value={disbandConfirmInput}
                  onChange={(e) => setDisbandConfirmInput(e.target.value)}
                  placeholder={disbandPrepared.confirmation}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={confirmDisbandMutation.isPending || disbandPrepared.clanId !== myClan.id || disbandConfirmInput.trim() !== disbandPrepared.confirmation}
                >
                  {confirmDisbandMutation.isPending ? 'Excluindo…' : 'Confirmar exclusão permanente'}
                </button>
                <button type="button" className="btn btn-outline" disabled={confirmDisbandMutation.isPending} onClick={() => { setDisbandPrepared(null); setDisbandConfirmInput(''); }}>Voltar</button>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
