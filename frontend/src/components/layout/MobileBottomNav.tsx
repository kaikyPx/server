import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { useEffect } from 'react';
import { Menu, X } from 'lucide-react';
import type { AuthUser } from '@/types/auth';
import { GAME_ICONS, type GameIconKey } from '@/lib/gameIcons';
import { tierForRating } from '@/lib/rankTiers';
import { InventoryNavItem } from './nav/InventoryNavItem';
import { RewardNoticeDot } from './nav/RewardNotice';
import { hasNavReward, NO_REWARD_NOTICES, type RewardNotices } from './nav/rewardNoticeModel';
import { INVENTORY_SLOT } from './nav/inventoryNav';

export interface MobileBottomNavProps {
  pathname: string;
  rewardNotices?: RewardNotices;
  user: AuthUser | null | undefined;
  frameKey?: string | null;
  nicknameColor?: string | null;
  overallStats: { wins?: number; losses?: number; games?: number } | null;
  sheetOpen: boolean;
  onSheetOpenChange: (open: boolean) => void;
  onNavigate: (to: string) => void;
  onLogout: () => void;
}

const SHEET_ITEMS: ReadonlyArray<{
  to: string;
  label: string;
  icon: GameIconKey;
}> = [
  { to: '/', label: 'Início', icon: 'home' },
  { to: INVENTORY_SLOT, label: 'Inventário', icon: 'inventario' },
  { to: '/loja', label: 'Loja', icon: 'loja' },
  { to: '/diamantes', label: 'Diamantes', icon: 'diamantes' },
  { to: '/duelo', label: 'Duelo', icon: 'duelo' },
  { to: '/ranking', label: 'Ranking', icon: 'ranking' },
  { to: '/pantheon', label: 'Reino dos Duelistas', icon: 'pantheon' },
  { to: '/torneios', label: 'Torneios', icon: 'torneios' },
  { to: '/clans', label: 'Clãs', icon: 'clans' },
  { to: '/chat', label: 'Chat', icon: 'chat' },
  { to: '/recompensas', label: 'Caixa de Recompensas', icon: 'recompensas' },
      { to: '/missoes', label: 'Missões', icon: 'missoes' },
  { to: '/passe', label: 'Passe de batalha', icon: 'passe' },
  { to: '/perfil', label: 'Perfil', icon: 'perfil' },
];

function isPathActive(pathname: string, target: string): boolean {
  if (target === '/') return pathname === '/';
  if (target === '/perfil') {
    return pathname === '/perfil' || pathname.startsWith('/perfil/') || pathname.startsWith('/profile/');
  }
  return pathname === target || pathname.startsWith(`${target}/`);
}

export function MobileBottomNav({
  pathname,
  rewardNotices = NO_REWARD_NOTICES,
  user,
  frameKey,
  nicknameColor,
  overallStats,
  sheetOpen,
  onSheetOpenChange,
  onNavigate,
  onLogout,
}: MobileBottomNavProps) {
  useEffect(() => {
    if (!sheetOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onSheetOpenChange(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sheetOpen, onSheetOpenChange]);

  const rating = Number(user?.rating ?? 0) || 0;
  const tier = tierForRating(rating);
  const initialLetter = (user?.username || 'D').slice(0, 1).toUpperCase();

  function handleNav(to: string) {
    onSheetOpenChange(false);
    onNavigate(to);
  }

  return (
    <>
      <div
        className={`md-mobile-sheet-backdrop${sheetOpen ? ' is-open' : ''}`}
        aria-hidden={!sheetOpen}
        onClick={() => onSheetOpenChange(false)}
      />

      <section
        id="md-mobile-slideup-menu"
        className={`md-mobile-sheet${sheetOpen ? ' is-open' : ''}`}
        role="dialog"
        aria-modal={sheetOpen}
        aria-label="Menu do MetaDuel"
        aria-hidden={!sheetOpen}
      >
        <div className="md-mobile-sheet-handle" aria-hidden="true" />
        <header className="md-mobile-sheet-header">
          <div className="md-mobile-sheet-brand">
            <img
              src="/assets/identity/metaduel-logo-prata-transparente.png"
              alt="MetaDuel"
            />
          </div>
          <span className="md-mobile-sheet-title">Menu</span>
          <div className="md-mobile-sheet-header-right">
            <button
              type="button"
              className="md-mobile-sheet-close"
              aria-label="Fechar menu"
              onClick={() => onSheetOpenChange(false)}
            >
              <X className="size-4" />
            </button>
          </div>
        </header>

        <div className="md-mobile-sheet-scroll">
          {/* Infos do player no topo: foto com moldura + nome centralizado com a foto; ranking inline abaixo */}
          <div className="md-mobile-sheet-profile" aria-label="Perfil do jogador">
            <div className="md-mobile-sheet-profile-top">
              <div className="md-mobile-sheet-avatar-slot">
                <span
                  className="md-avatar-portrait md-mobile-sheet-avatar"
                  data-md-frame={frameKey || undefined}
                >
                  {user?.avatarUrl ? (
                    <img className="avatar-image" src={user.avatarUrl} alt={user.username} />
                  ) : (
                    <span className="md-mobile-sheet-avatar-fallback">{initialLetter}</span>
                  )}
                </span>
              </div>

              <div className="md-mobile-sheet-identity">
                <strong
                  className="md-mobile-sheet-username"
                  data-md-cosmetic-color={nicknameColor || undefined}
                >
                  {<PlayerName name={user?.username || 'Duelista visitante'} userId={user?.id}/>}
                </strong>
              </div>
            </div>

            <div className="md-mobile-sheet-rank-inline" aria-label="Ranking atual">
              <img
                className="md-mobile-sheet-rank-emblem"
                src={tier.image}
                alt={`Patente ${tier.name}`}
                loading="lazy"
                decoding="async"
              />
              <span className="md-mobile-sheet-rank-sep" aria-hidden="true">
                -
              </span>
              <strong className="md-mobile-sheet-rank-name">{tier.name}</strong>
              <span className="md-mobile-sheet-rank-sep" aria-hidden="true">
                -
              </span>
              <span className="md-mobile-sheet-rank-pts">
                {rating.toLocaleString('pt-BR')} PTS
              </span>
            </div>

            {user ? (
              <>
                <div className="md-mobile-sheet-record-grid" aria-label="Histórico de vitórias e derrotas">
                  <div className="md-mobile-sheet-record-card md-mobile-sheet-record-card--win">
                    <span className="md-mobile-sheet-record-label">✦ VITÓRIAS</span>
                    <strong>
                      {overallStats ? Number(overallStats.wins ?? 0).toLocaleString('pt-BR') : '—'}
                    </strong>
                  </div>
                  <div className="md-mobile-sheet-record-card md-mobile-sheet-record-card--loss">
                    <span className="md-mobile-sheet-record-label">◇ DERROTAS</span>
                    <strong>
                      {overallStats ? Number(overallStats.losses ?? 0).toLocaleString('pt-BR') : '—'}
                    </strong>
                  </div>
                </div>

                <div className="md-mobile-sheet-wallet" aria-label="Saldos do jogador">
                  <button
                    type="button"
                    className="md-mobile-sheet-wallet-pill"
                    onClick={() => handleNav('/loja')}
                  >
                    <span>
                      <img src={GAME_ICONS.ouro} alt="" aria-hidden="true" /> OURO
                    </span>
                    <strong>{Number(user.coins ?? 0).toLocaleString('pt-BR')}</strong>
                  </button>
                  <button
                    type="button"
                    className="md-mobile-sheet-wallet-pill"
                    onClick={() => handleNav('/diamantes')}
                  >
                    <span>
                      <img src={GAME_ICONS.diamantes} alt="" aria-hidden="true" /> DIAM.
                    </span>
                    <strong>{Number(user.diamonds ?? 0).toLocaleString('pt-BR')}</strong>
                  </button>
                  <button
                    type="button"
                    className="md-mobile-sheet-wallet-pill"
                    onClick={() => handleNav('/torneios')}
                  >
                    <span>
                      <img src={GAME_ICONS.chips} alt="" aria-hidden="true" /> CHIPS
                    </span>
                    <strong>{Number(user.tournamentChips ?? 0).toLocaleString('pt-BR')}</strong>
                  </button>
                </div>

                <div className="md-mobile-sheet-profile-actions">
                  <button
                    type="button"
                    className="md-mobile-sheet-btn-primary"
                    onClick={() => handleNav('/perfil')}
                  >
                    Ver meu perfil
                  </button>
                  <button
                    type="button"
                    className="md-mobile-sheet-btn-quiet"
                    onClick={() => {
                      onSheetOpenChange(false);
                      onLogout();
                    }}
                  >
                    Sair
                  </button>
                </div>
              </>
            ) : (
              <div className="md-mobile-sheet-profile-actions">
                <button
                  type="button"
                  className="md-mobile-sheet-btn-primary"
                  onClick={() => window.location.assign('/login')}
                >
                  Entrar ou criar conta ↗
                </button>
              </div>
            )}
          </div>

          {/* Itens do menu embaixo das informações do jogador */}
          <nav className="md-mobile-sheet-grid" aria-label="Áreas do MetaDuel">
            {SHEET_ITEMS.map((item) =>
              item.to === INVENTORY_SLOT ? (
                <InventoryNavItem key={item.to} variant="sheet" pathname={pathname} onNavigate={handleNav} />
              ) : (
              <button
                key={item.to}
                type="button"
                data-reino-duelistas={item.to === '/pantheon' ? '' : undefined}
                className={`md-mobile-sheet-item${isPathActive(pathname, item.to) ? ' active' : ''}${item.to === '/duelo' ? ' md-nav-accent-duel' : item.to === '/torneios' ? ' md-nav-accent-tournaments' : item.to === '/diamantes' ? ' md-nav-accent-diamonds' : ''}`}
                onClick={() => handleNav(item.to)}
              >
                <img
                  className="md-nav-glyph md-game-icon"
                  src={GAME_ICONS[item.icon]}
                  alt=""
                  aria-hidden="true"
                  decoding="async"
                />
                <span className="md-reward-notice-label">{item.label}<RewardNoticeDot show={hasNavReward(item.to, rewardNotices)}/></span>
              </button>
              ),
            )}
          </nav>
        </div>
      </section>

      <nav className="md-mobile-bottom-nav" aria-label="Navegação rápida mobile">
        <button
          type="button"
          className={`md-mobile-bottom-btn md-nav-accent-duel${isPathActive(pathname, '/duelo') ? ' active' : ''}`}
          aria-current={isPathActive(pathname, '/duelo') ? 'page' : undefined}
          onClick={() => handleNav('/duelo')}
        >
          <img
            className="md-nav-glyph md-game-icon"
            src={GAME_ICONS.duelo}
            alt=""
            aria-hidden="true"
            decoding="async"
          />
          <span>Duelo</span>
        </button>

        <button
          type="button"
          className={`md-mobile-bottom-btn${isPathActive(pathname, '/loja') ? ' active' : ''}`}
          aria-current={isPathActive(pathname, '/loja') ? 'page' : undefined}
          onClick={() => handleNav('/loja')}
        >
          <img
            className="md-nav-glyph md-game-icon"
            src={GAME_ICONS.loja}
            alt=""
            aria-hidden="true"
            decoding="async"
          />
          <span>Loja</span>
        </button>

        <button
          type="button"
          className={`md-mobile-bottom-btn${isPathActive(pathname, '/chat') ? ' active' : ''}`}
          aria-current={isPathActive(pathname, '/chat') ? 'page' : undefined}
          onClick={() => handleNav('/chat')}
        >
          <img
            className="md-nav-glyph md-game-icon"
            src={GAME_ICONS.chat}
            alt=""
            aria-hidden="true"
            decoding="async"
          />
          <span>Chat</span>
        </button>

        <button
          type="button"
          className={`md-mobile-bottom-btn${sheetOpen ? ' active' : ''}`}
          aria-expanded={sheetOpen}
          aria-controls="md-mobile-slideup-menu"
          onClick={() => onSheetOpenChange(!sheetOpen)}
        >
          <Menu className="size-[21px]" aria-hidden="true" />
          <span className="md-reward-notice-label">Menu<RewardNoticeDot show={rewardNotices.missions || rewardNotices.pass}/></span>
        </button>
      </nav>
    </>
  );
}
