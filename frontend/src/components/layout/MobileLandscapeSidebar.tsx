import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { useEffect } from 'react';
import { Link } from 'react-router';
import { Menu, X } from 'lucide-react';
import type { AuthUser } from '@/types/auth';
import { GAME_ICONS, type GameIconKey } from '@/lib/gameIcons';
import { tierForRating } from '@/lib/rankTiers';
import { InventoryNavItem } from './nav/InventoryNavItem';
import { RewardNoticeDot } from './nav/RewardNotice';
import { hasNavReward, NO_REWARD_NOTICES, type RewardNotices } from './nav/rewardNoticeModel';
import { INVENTORY_SLOT } from './nav/inventoryNav';

export interface MobileLandscapeSidebarProps {
  pathname: string;
  rewardNotices?: RewardNotices;
  user: AuthUser | null | undefined;
  frameKey?: string | null;
  nicknameColor?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (to: string) => void;
  onLogout: () => void;
}

const NAV_GROUPS: ReadonlyArray<{
  heading: string;
  items: ReadonlyArray<{ to: string; label: string; icon: GameIconKey; badge?: string }>;
}> = [
  {
    heading: 'EXPLORAR',
    items: [
      { to: '/', label: 'Início', icon: 'home' },
      { to: INVENTORY_SLOT, label: 'Inventário', icon: 'inventario' },
      { to: '/loja', label: 'Loja', icon: 'loja' },
      { to: '/diamantes', label: 'Diamantes', icon: 'diamantes' },
    ],
  },
  {
    heading: 'JOGAR E COMPETIR',
    items: [
      { to: '/duelo', label: 'Duelo', icon: 'duelo' },
      { to: '/ranking', label: 'Ranking', icon: 'ranking', badge: 'TOP' },
      { to: '/pantheon', label: 'Reino dos Duelistas', icon: 'pantheon' },
      { to: '/torneios', label: 'Torneios', icon: 'torneios', badge: 'MD1' },
      { to: '/clans', label: 'Clãs', icon: 'clans' },
    ],
  },
  {
    heading: 'COMUNIDADE E CONTA',
    items: [
      { to: '/chat', label: 'Chat', icon: 'chat' },
      { to: '/recompensas', label: 'Caixa de Recompensas', icon: 'recompensas' },
      { to: '/missoes', label: 'Missões', icon: 'missoes' },
      { to: '/passe', label: 'Passe de batalha', icon: 'passe' },
      { to: '/perfil', label: 'Perfil', icon: 'perfil' },
    ],
  },
];

function isPathActive(pathname: string, target: string): boolean {
  if (target === '/') return pathname === '/';
  if (target === '/perfil') {
    return pathname === '/perfil' || pathname.startsWith('/perfil/') || pathname.startsWith('/profile/');
  }
  return pathname === target || pathname.startsWith(`${target}/`);
}

/**
 * Menu lateral exclusivo para Mobile Horizontal (Landscape):
 * - Fechado: faixa lateral na esquerda com atalhos rápidos (Duelo, Loja, Chat) + Menu no final.
 * - Aberto: fullscreen com faixa do jogador estilo topbar + menu em colunas.
 */
export function MobileLandscapeSidebar({
  pathname,
  rewardNotices = NO_REWARD_NOTICES,
  user,
  frameKey,
  nicknameColor,
  open,
  onOpenChange,
  onNavigate,
  onLogout,
}: MobileLandscapeSidebarProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onOpenChange(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const initialLetter = (user?.username || 'D').slice(0, 1).toUpperCase();
  const rating = Number(user?.rating ?? 0) || 0;
  const tier = tierForRating(rating);

  function handleNav(to: string) {
    onOpenChange(false);
    onNavigate(to);
  }

  return (
    <div className="md-ls-root">
      {/* Faixa lateral fechada com os 3 atalhos rápidos + botão Menu no final */}
      {!open ? (
        <aside className="md-ls-rail" aria-label="Navegação rápida mobile horizontal">
          <nav className="md-ls-rail-nav" aria-label="Atalhos rápidos">
            <button
              type="button"
              className={`md-ls-rail-btn md-nav-accent-duel${isPathActive(pathname, '/duelo') ? ' active' : ''}`}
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
              className={`md-ls-rail-btn${isPathActive(pathname, '/loja') ? ' active' : ''}`}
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
              className={`md-ls-rail-btn${isPathActive(pathname, '/chat') ? ' active' : ''}`}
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
          </nav>

          <div className="md-ls-rail-footer">
            <button
              type="button"
              className="md-ls-rail-btn md-ls-rail-btn--menu"
              aria-label={rewardNotices.missions || rewardNotices.pass ? "Abrir Menu, recompensa disponível" : "Abrir Menu"}
              aria-expanded={false}
              aria-controls="md-ls-drawer"
              onClick={() => onOpenChange(true)}
            >
              <Menu className="size-[23px] shrink-0" aria-hidden="true" />
              <span className="md-reward-notice-label">Menu<RewardNoticeDot show={rewardNotices.missions || rewardNotices.pass}/></span>
            </button>
          </div>
        </aside>
      ) : null}

      {/* Backdrop para fechar clicando fora */}
      <div
        className={`md-ls-backdrop${open ? ' is-open' : ''}`}
        aria-hidden={!open}
        onClick={() => onOpenChange(false)}
      />

      {/* Drawer fullscreen com barra do jogador (estilo topbar) + menu */}
      <aside
        id="md-ls-drawer"
        className={`md-ls-drawer${open ? ' is-open' : ''}`}
        aria-label="Menu lateral do MetaDuel"
        aria-hidden={!open}
      >
        <div className="md-ls-drawer-head">
          <Link to="/" className="md-ls-brand" onClick={() => onOpenChange(false)}>
            <img
              src="/assets/identity/metaduel-logo-prata-transparente.png"
              alt="MetaDuel"
            />
          </Link>

          {/* Infos do player no mesmo formato da topbar, entre a logo e o X */}
          <div className="md-ls-player-strip" aria-label="Informações do duelista">
            <div className="md-ls-player-strip-left">
              <button
                type="button"
                className="md-topbar-player-btn"
                onClick={() => (user ? handleNav('/perfil') : window.location.assign('/login'))}
              >
                <span className="md-ls-strip-avatar-slot">
                  <span
                    className="md-avatar-portrait md-topbar-avatar"
                    data-md-frame={frameKey || undefined}
                  >
                    {user?.avatarUrl ? (
                      <img className="avatar-image" src={user.avatarUrl} alt={user.username} />
                    ) : (
                      <span className="md-ls-strip-avatar-fallback">{initialLetter}</span>
                    )}
                  </span>
                </span>
                <span className="md-topbar-identity">
                  <strong
                    className="md-ls-strip-username"
                    data-md-cosmetic-color={nicknameColor || undefined}
                  >
                    {<PlayerName name={user?.username || 'Duelista visitante'} userId={user?.id}/>}
                  </strong>
                </span>
              </button>

              <button
                type="button"
                className="md-topbar-rank-panel md-ls-strip-rank"
                title="Ver ranking competitivo"
                onClick={() => handleNav('/ranking')}
              >
                <img
                  className="md-ls-strip-rank-emblem"
                  src={tier.image}
                  alt={`Patente ${tier.name}`}
                  loading="lazy"
                  decoding="async"
                />
                <span className="md-topbar-rank-copy">
                  <strong className="md-ls-strip-rank-name">{tier.name}</strong>
                  <span className="md-ls-strip-rank-pts">
                    {rating.toLocaleString('pt-BR')} PTS
                  </span>
                </span>
              </button>

              {user ? (
                <div className="md-ls-strip-currencies" aria-label="Saldos do duelista">
                  <button
                    type="button"
                    className="md-topbar-currency md-topbar-currency--gold md-ls-strip-currency"
                    title="Ouro — Abrir o Mercado"
                    aria-label={`Ouro: ${Number(user.coins ?? 0).toLocaleString('pt-BR')}`}
                    onClick={() => handleNav('/loja')}
                  >
                    <img
                      className="md-ls-strip-currency-icon"
                      src={GAME_ICONS.ouro}
                      alt=""
                      aria-hidden="true"
                    />
                    <strong className="md-topbar-currency-val">
                      {Number(user.coins ?? 0).toLocaleString('pt-BR')}
                    </strong>
                  </button>

                  <button
                    type="button"
                    className="md-topbar-currency md-topbar-currency--diamonds md-ls-strip-currency"
                    title="Diamantes — Abrir central de recarga"
                    aria-label={`Diamantes: ${Number(user.diamonds ?? 0).toLocaleString('pt-BR')}`}
                    onClick={() => handleNav('/diamantes')}
                  >
                    <img
                      className="md-ls-strip-currency-icon"
                      src={GAME_ICONS.diamantes}
                      alt=""
                      aria-hidden="true"
                    />
                    <strong className="md-topbar-currency-val">
                      {Number(user.diamonds ?? 0).toLocaleString('pt-BR')}
                    </strong>
                  </button>

                  <button
                    type="button"
                    className="md-topbar-currency md-topbar-currency--chips md-ls-strip-currency"
                    title="Chips de torneio — Consultar torneios"
                    aria-label={`Chips: ${Number(user.tournamentChips ?? 0).toLocaleString('pt-BR')}`}
                    onClick={() => handleNav('/torneios')}
                  >
                    <img
                      className="md-ls-strip-currency-icon"
                      src={GAME_ICONS.chips}
                      alt=""
                      aria-hidden="true"
                    />
                    <strong className="md-topbar-currency-val">
                      {Number(user.tournamentChips ?? 0).toLocaleString('pt-BR')}
                    </strong>
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            className="md-ls-close-btn"
            aria-label="Fechar menu"
            onClick={() => onOpenChange(false)}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="md-ls-drawer-scroll">

          <nav className="md-ls-nav" aria-label="Navegação principal">
            {NAV_GROUPS.map((group) => (
              <div key={group.heading} className="md-ls-nav-group">
                <span className="md-ls-nav-heading">{group.heading}</span>
                {group.items.map((item) =>
                  item.to === INVENTORY_SLOT ? (
                    <InventoryNavItem key={item.to} variant="landscape" pathname={pathname} onNavigate={handleNav} />
                  ) : (
                  <button
                    key={item.to}
                    type="button"
                    data-reino-duelistas={item.to === '/pantheon' ? '' : undefined}
                className={`md-ls-nav-item${isPathActive(pathname, item.to) ? ' active' : ''}${item.to === '/duelo' ? ' md-nav-accent-duel' : item.to === '/torneios' ? ' md-nav-accent-tournaments' : item.to === '/diamantes' ? ' md-nav-accent-diamonds' : ''}`}
                    onClick={() => handleNav(item.to)}
                  >
                    <img
                      className="md-ls-nav-glyph md-game-icon"
                      src={GAME_ICONS[item.icon]}
                      alt=""
                      aria-hidden="true"
                      decoding="async"
                    />
                    <span className="md-ls-nav-label md-reward-notice-label">{item.label}<RewardNoticeDot show={hasNavReward(item.to, rewardNotices)}/></span>
                    {item.badge ? <span className="md-ls-nav-badge">{item.badge}</span> : null}
                  </button>
                  ),
                )}
              </div>
            ))}
          </nav>

          {user ? (
            <div className="md-ls-footer">
              <button
                type="button"
                className="md-ls-logout-btn"
                onClick={() => {
                  onOpenChange(false);
                  onLogout();
                }}
              >
                Sair da conta
              </button>
            </div>
          ) : (
            <div className="md-ls-footer">
              <button
                type="button"
                className="md-ls-auth-btn"
                onClick={() => window.location.assign('/login')}
              >
                Entrar ou criar conta ↗
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
