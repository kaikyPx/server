import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useBodyClass, useLegacyStylesheets } from '@/lib/legacyStyles';
import { GAME_ICONS, type GameIconKey } from '@/lib/gameIcons';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { useViewport } from '@/lib/viewport';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { MobileLandscapeSidebar } from '@/components/layout/MobileLandscapeSidebar';
import { RewardNoticeDot, useRewardNotices } from '@/components/layout/nav/RewardNotice';
import { hasNavReward } from '@/components/layout/nav/rewardNoticeModel';
import { ShellTopbar } from '@/components/layout/ShellTopbar';
import { InventoryNavItem } from '@/components/layout/nav/InventoryNavItem';
import { INVENTORY_SLOT } from '@/components/layout/nav/inventoryNav';
import { useSession } from '@/features/auth/hooks/useSession';
import { logoutSession } from '@/features/auth/services/auth.service';
import { disconnectSocket } from '@/lib/socket';
import { fetchPublicProfile } from '@/features/profile/services/profile.service';
import { fetchCosmeticsState } from '@/features/shop/services/shop.service';
import { RewardMailButton, useRewardMailNotice } from '@/features/reward-mail/RewardMailNotice';
import { DailyNewsGate } from '@/features/daily-news/DailyNewsGate';
import { DuelChallengeCenter } from '@/features/chat/components/DuelChallengeCenter';
import { StarterChoiceModal } from '@/features/auth/components/StarterChoiceModal';
import { DuelPresenceOverlay } from '@/features/duel/components/presence/DuelPresenceOverlay';
import { useStarterChoiceStatus } from '@/features/auth/hooks/useStarterChoiceStatus';
import { useDuelStore } from '@/features/duel/store/duel.store';
import { useDeckEditorUiStore } from '@/features/decks/store/deckEditorUi.store';
import {
  seedPlayerAppearance,
  startAppearanceSync,
} from '@/components/shared/cosmetics/cosmeticAppearance.store';

function isActivePath(pathname: string, target: string): boolean {
  if (target === '/') return pathname === '/';
  if (target === '/perfil') {
    return pathname === '/perfil' || pathname.startsWith('/perfil/') || pathname.startsWith('/profile/');
  }
  return pathname === target || pathname.startsWith(`${target}/`);
}

const DESKTOP_NAV_GROUPS: ReadonlyArray<{
  heading: string;
  items: ReadonlyArray<{
    to: string;
    view: string;
    label: string;
    title: string;
    icon: GameIconKey;
    badge?: string;
    badgeClass?: string;
    liveDot?: boolean;
  }>;
}> = [
  {
    heading: 'EXPLORAR',
    items: [
      { to: '/', view: 'inicio', label: 'Início', title: 'Início', icon: 'home' },
      { to: INVENTORY_SLOT, view: 'inventario', label: 'Inventário', title: 'Inventário', icon: 'inventario' },
      { to: '/loja', view: 'loja', label: 'Loja', title: 'Loja e cosméticos', icon: 'loja' },
      { to: '/diamantes', view: 'diamantes', label: 'Diamantes', title: 'Recarga de Diamantes', icon: 'diamantes' },
    ],
  },
  {
    heading: 'JOGAR E COMPETIR',
    items: [
      { to: '/duelo', view: 'duelo', label: 'Duelo', title: 'Duelo online', icon: 'duelo', liveDot: true },
      {
        to: '/ranking',
        view: 'ranking',
        label: 'Ranking',
        title: 'Ranking competitivo',
        icon: 'ranking',
        badge: 'TOP',
        badgeClass: 'ranking-nav-count',
      },
      { to: '/pantheon', view: 'pantheon', label: 'Reino dos Duelistas', title: 'Reino dos Duelistas — circuito supremo', icon: 'pantheon' },
      {
        to: '/torneios',
        view: 'torneios',
        label: 'Torneios',
        title: 'Torneios MD1',
        icon: 'torneios',
        badge: 'MD1',
      },
      { to: '/clans', view: 'clans', label: 'Clãs', title: 'Clãs e guildas', icon: 'clans' },
    ],
  },
  {
    heading: 'COMUNIDADE E CONTA',
    items: [
      { to: '/chat', view: 'chat', label: 'Chat', title: 'Chat global e do clã', icon: 'chat' },
      { to: '/recompensas', view: 'recompensas', label: 'Caixa de Recompensas', title: 'Caixa de Recompensas', icon: 'recompensas' },
      { to: '/missoes', view: 'missoes', label: 'Missões', title: 'Missões e recompensas', icon: 'missoes' },
      { to: '/passe', view: 'passe', label: 'Passe de batalha', title: 'Passe de batalha', icon: 'passe' },
      { to: '/perfil', view: 'perfil', label: 'Perfil', title: 'Seu perfil', icon: 'perfil' },
    ],
  },
];

export function GameShellLayout() {
  useLegacyStylesheets('app', 'MetaDuel TCG Online — Entre na Arena');

  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { data: user } = useSession();
  const viewport = useViewport();
  const duelPhase = useDuelStore((s) => s.phase);
  const dailyNewsPresence = useDuelStore((s) => s.presence);
  const isEditingDeck = useDeckEditorUiStore((s) => s.isEditingDeck);
  const starterStatusQuery = useStarterChoiceStatus(Boolean(user));
  const starterChoicePending = starterStatusQuery.data?.pending === true;

  const isMobilePortrait = viewport.tier === 'mobile-portrait';
  const isMobileLandscape = viewport.tier === 'mobile-landscape';
  // Só a página /duelo vira arena: fora dela o duelo aparece no overlay de presença.
  const isInDuelArena =
    pathname === '/duelo' && (duelPhase === 'janken' || duelPhase === 'board' || duelPhase === 'ended');
  const isInDeckEditor = pathname === '/decks' && isEditingDeck;
  const isFullscreenMode = isInDuelArena || isInDeckEditor;

  const mailCount = useRewardMailNotice(user?.id, !isFullscreenMode && !starterChoicePending, () => navigate('/recompensas'));
  const rewardNotices = useRewardNotices(user?.id, !isFullscreenMode && !starterChoicePending);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [landscapeMenuOpen, setLandscapeMenuOpen] = useState(false);

  useBodyClass('md-mobile-menu-open', mobileSheetOpen || landscapeMenuOpen);

  // Carrega o histórico resumido (vitórias/derrotas) para o menu mobile portrait.
  const ownProfileQuery = useQuery({
    queryKey: ['profile', user?.id ?? 0],
    queryFn: () => fetchPublicProfile(user!.id),
    enabled: Boolean(user?.id) && isMobilePortrait && !isInDuelArena,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  // Carrega os cosméticos equipados (moldura e cor do nome) compartilhando cache com a Loja.
  const cosmeticsQuery = useQuery({
    queryKey: queryKeys.shop.cosmetics,
    queryFn: fetchCosmeticsState,
    enabled: Boolean(user?.id),
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  // Ciclo único de aparência dos outros jogadores (lotes, cache de 45 s e socket).
  useEffect(() => startAppearanceSync(), []);

  // O próprio equipamento já vem do estado de cosméticos: semeia o store sem nova requisição.
  const ownEquipped = cosmeticsQuery.data?.equipped;
  useEffect(() => {
    if (user?.id && ownEquipped) seedPlayerAppearance(user.id, ownEquipped);
  }, [user?.id, ownEquipped]);

  useEffect(() => {
    setMobileSheetOpen(false);
    setLandscapeMenuOpen(false);
  }, [pathname]);

  async function handleLogout() {
    try {
      await logoutSession();
    } finally {
      // Encerra o socket antes de sair: ele não pode seguir recebendo o chat da conta anterior.
      disconnectSocket();
      window.location.replace('/login');
    }
  }

  function go(to: string) {
    setMobileSheetOpen(false);
    setLandscapeMenuOpen(false);
    navigate(to);
  }

  const overallStats =
    ownProfileQuery.data?.profile?.overallStats ??
    ownProfileQuery.data?.profile?.rankedStats ??
    ownProfileQuery.data?.overallStats ??
    ownProfileQuery.data?.stats ??
    null;

  const equipped = cosmeticsQuery.data?.equipped;
  const frameKey = equipped?.frame_key ?? null;
  const nicknameColor = equipped?.nickname_color ?? null;

  const showTopbar = !isMobilePortrait && !isFullscreenMode;

  return (
    <>
      <div
        className={`app-shell${isMobileLandscape ? ' md-shell-landscape' : ''}${isMobilePortrait ? ' md-shell-portrait' : ''}${isInDeckEditor ? ' md-shell-deck-editor' : ''}`}
        data-viewport-tier={viewport.tier}
        data-viewport-orientation={viewport.orientation}
      >
        {isInDuelArena ? null : isMobileLandscape ? (
          <MobileLandscapeSidebar
            pathname={pathname}
            user={user}
            frameKey={frameKey}
            nicknameColor={nicknameColor}
            rewardNotices={rewardNotices}
            open={landscapeMenuOpen}
            onOpenChange={setLandscapeMenuOpen}
            onNavigate={go}
            onLogout={() => void handleLogout()}
          />
        ) : !isFullscreenMode && !isMobilePortrait ? (
          <aside
            className="sidebar md-desktop-sidebar"
            id="site-sidebar"
            aria-label="Menu de navegação do MetaDuel"
          >
            <div className="sidebar-inner" id="sidebar-inner">
              <Link className="brand md-sidebar-brand" to="/" aria-label="MetaDuel — início">
                <img
                  className="brand-logo md-sidebar-brand-logo"
                  src="/assets/identity/metaduel-logo-prata-transparente.png"
                  alt="MetaDuel — O destino é forjado no duelo"
                />
              </Link>

              <nav className="side-nav md-desktop-nav" aria-label="Navegação principal">
                {DESKTOP_NAV_GROUPS.map((group) => (
                  <div key={group.heading} className="md-desktop-nav-group">
                    <span className="md-side-nav-heading" role="presentation">
                      {group.heading}
                    </span>
                    {group.items.map((item) =>
                      item.to === INVENTORY_SLOT ? (
                        <InventoryNavItem key={item.to} variant="desktop" pathname={pathname} onNavigate={go} />
                      ) : (
                      <button
                        key={item.to}
                        type="button"
                        className={`nav-item${isActivePath(pathname, item.to) ? ' active' : ''}${item.to === '/duelo' ? ' md-nav-accent-duel' : item.to === '/torneios' ? ' md-nav-accent-tournaments' : item.to === '/diamantes' ? ' md-nav-accent-diamonds' : ''}`}
                        data-view={item.view}
                        title={item.title}
                        aria-label={`${item.title}${hasNavReward(item.to, rewardNotices) ? ", recompensa disponível" : ""}`}
                        onClick={() => go(item.to)}
                      >
                        <span className="nav-icon">
                          <img
                            className="md-nav-glyph md-game-icon"
                            src={GAME_ICONS[item.icon]}
                            alt=""
                            aria-hidden="true"
                            decoding="async"
                          />
                        </span>
                        <span className="nav-label md-reward-notice-label">{item.label}<RewardNoticeDot show={hasNavReward(item.to, rewardNotices)}/></span>
                        {item.liveDot ? <span className="live-dot" /> : null}
                        {item.badge ? (
                          <span className={`nav-count${item.badgeClass ? ` ${item.badgeClass}` : ''}`}>
                            {item.badge}
                          </span>
                        ) : null}
                      </button>
                      ),
                    )}
                  </div>
                ))}

              </nav>

              <div className="md-desktop-sidebar-footer">
                {user ? (
                  <button
                    type="button"
                    className="md-sidebar-logout-btn"
                    id="logout-btn"
                    onClick={() => void handleLogout()}
                  >
                    Sair da conta
                  </button>
                ) : (
                  <button
                    type="button"
                    className="md-sidebar-login-btn"
                    id="open-auth"
                    onClick={() => window.location.assign('/login')}
                  >
                    Entrar ou criar conta ↗
                  </button>
                )}
              </div>
            </div>
          </aside>
        ) : null}

        <main className={`main-area${showTopbar ? ' md-has-fixed-topbar' : ''}`}>
          {showTopbar ? (
            <ShellTopbar
              user={user}
              frameKey={frameKey}
              nicknameColor={nicknameColor}
              compact={isMobileLandscape}
              mailCount={mailCount}
              onNavigate={go}
            />
          ) : null}

          {user && isMobilePortrait && !isFullscreenMode ? <div className="md-mail-mobile-row"><RewardMailButton count={mailCount} onOpen={()=>go('/recompensas')}/></div> : null}
          <Outlet />
        </main>
      </div>

      {isMobilePortrait && !isInDuelArena ? (
        <MobileBottomNav
          pathname={pathname}
          user={user}
          frameKey={frameKey}
          nicknameColor={nicknameColor}
          overallStats={overallStats}
          rewardNotices={rewardNotices}
          sheetOpen={mobileSheetOpen}
          onSheetOpenChange={setMobileSheetOpen}
          onNavigate={go}
          onLogout={() => void handleLogout()}
        />
      ) : null}

      <DailyNewsGate key={user?.id ?? 0} enabled={Boolean(user) && !isFullscreenMode && !starterChoicePending && !starterStatusQuery.isPending && duelPhase === 'lobby' && (dailyNewsPresence ? dailyNewsPresence.status === 'none' : pathname !== '/duelo')} />
      <StarterChoiceModal open={starterChoicePending} />
      {user ? <DuelChallengeCenter /> : null}
      {user ? <DuelPresenceOverlay /> : null}
    </>
  );
}
