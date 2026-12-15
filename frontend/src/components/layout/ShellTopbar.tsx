import { RewardMailButton } from '@/features/reward-mail/RewardMailNotice';
import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { AuthUser } from '@/types/auth';
import { GAME_ICONS } from '@/lib/gameIcons';
import { tierForRating } from '@/lib/rankTiers';

const TOPBAR_COLLAPSED_STORAGE_KEY = 'md_topbar_collapsed';

function readInitialCollapsed(): boolean {
  try {
    return window.localStorage.getItem(TOPBAR_COLLAPSED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export interface ShellTopbarProps {
  user: AuthUser | null | undefined;
  frameKey?: string | null;
  nicknameColor?: string | null;
  compact?: boolean;
  mailCount?: number;
  onNavigate: (to: string) => void;
}

export function ShellTopbar({
  user,
  frameKey,
  nicknameColor,
  compact = false,
  mailCount = 0,
  onNavigate,
}: ShellTopbarProps) {
  const [collapsed, setCollapsed] = useState<boolean>(readInitialCollapsed);

  const initialLetter = (user?.username || 'D').slice(0, 1).toUpperCase();
  const rating = Number(user?.rating ?? 0) || 0;
  const tier = tierForRating(rating);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(TOPBAR_COLLAPSED_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  return (
    <header
      className={`md-shell-topbar${compact ? ' md-shell-topbar--landscape' : ''}${
        collapsed ? ' md-shell-topbar--collapsed' : ' md-shell-topbar--expanded'
      }`}
      aria-label="Barra superior do duelista"
    >
      <div className="md-topbar-left">
        <div className="md-topbar-player-group">
          {!collapsed ? (
            <button
              type="button"
              className="md-topbar-avatar-btn"
              title={user ? 'Abrir meu perfil' : 'Entrar ou criar conta'}
              onClick={() => (user ? onNavigate('/perfil') : window.location.assign('/login'))}
            >
              <span className="md-topbar-avatar-slot">
                <span
                  className="md-avatar-portrait md-topbar-avatar"
                  data-md-frame={frameKey || undefined}
                >
                  {user?.avatarUrl ? (
                    <img className="avatar-image" src={user.avatarUrl} alt={user.username} />
                  ) : (
                    <span className="md-topbar-avatar-fallback">{initialLetter}</span>
                  )}
                </span>
              </span>
            </button>
          ) : null}

          <div className="md-topbar-identity">
            <button
              type="button"
              className="md-topbar-name-btn"
              title={user ? 'Abrir meu perfil' : 'Entrar ou criar conta'}
              onClick={() => (user ? onNavigate('/perfil') : window.location.assign('/login'))}
            >
              <strong
                className="md-topbar-username"
                data-md-user-id={user ? String(user.id) : undefined}
                data-md-cosmetic-color={nicknameColor || undefined}
              >
                {<PlayerName name={user?.username || 'Duelista visitante'} userId={user?.id}/>}
              </strong>
            </button>
          </div>
        </div>

        {collapsed ? (
          <button
            type="button"
            className="md-topbar-rank-tag md-topbar-rank-tag--inline"
            title="Ver ranking competitivo"
            onClick={() => onNavigate('/ranking')}
          >
            <img
              className="md-topbar-rank-emblem"
              src={tier.image}
              alt={`Patente ${tier.name}`}
              loading="lazy"
              decoding="async"
            />
            <strong className="md-topbar-rank-name">{tier.name}</strong>
            <span className="md-topbar-rank-sep" aria-hidden="true">
              ·
            </span>
            <span className="md-topbar-rank-pts">{rating.toLocaleString('pt-BR')} PTS</span>
          </button>
        ) : (
          <button
            type="button"
            className="md-topbar-rank-panel"
            title="Ver ranking competitivo"
            onClick={() => onNavigate('/ranking')}
          >
            <img
              className="md-topbar-rank-emblem"
              src={tier.image}
              alt={`Patente ${tier.name}`}
              loading="lazy"
              decoding="async"
            />
            <span className="md-topbar-rank-copy">
              <strong className="md-topbar-rank-name">{tier.name}</strong>
              <span className="md-topbar-rank-pts">
                {rating.toLocaleString('pt-BR')} PTS
              </span>
            </span>
          </button>
        )}

        {user ? (
          <div className="md-topbar-currencies" aria-label="Saldos do duelista">
            <button
              type="button"
              className="md-topbar-currency md-topbar-currency--gold"
              title="Ouro — Abrir o Mercado"
              aria-label={`Ouro: ${Number(user.coins ?? 0).toLocaleString('pt-BR')}`}
              onClick={() => onNavigate('/loja')}
            >
              <img
                className="md-topbar-currency-icon"
                src={GAME_ICONS.ouro}
                alt=""
                aria-hidden="true"
              />
              <strong className="md-topbar-currency-val" id="sidebar-coins">
                {Number(user.coins ?? 0).toLocaleString('pt-BR')}
              </strong>
            </button>

            <button
              type="button"
              className="md-topbar-currency md-topbar-currency--diamonds"
              title="Diamantes — Abrir central de recarga"
              aria-label={`Diamantes: ${Number(user.diamonds ?? 0).toLocaleString('pt-BR')}`}
              onClick={() => onNavigate('/diamantes')}
            >
              <img
                className="md-topbar-currency-icon"
                src={GAME_ICONS.diamantes}
                alt=""
                aria-hidden="true"
              />
              <strong className="md-topbar-currency-val" id="sidebar-diamonds">
                {Number(user.diamonds ?? 0).toLocaleString('pt-BR')}
              </strong>
            </button>

            <button
              type="button"
              className="md-topbar-currency md-topbar-currency--chips"
              title="Chips de torneio — Consultar torneios"
              aria-label={`Chips: ${Number(user.tournamentChips ?? 0).toLocaleString('pt-BR')}`}
              onClick={() => onNavigate('/torneios')}
            >
              <img
                className="md-topbar-currency-icon"
                src={GAME_ICONS.chips}
                alt=""
                aria-hidden="true"
              />
              <strong className="md-topbar-currency-val" id="sidebar-tournament-chips">
                {Number(user.tournamentChips ?? 0).toLocaleString('pt-BR')}
              </strong>
            </button>
          </div>
        ) : null}
      </div>

      <div className="md-topbar-right">
        {user ? <RewardMailButton count={mailCount} onOpen={()=>onNavigate('/recompensas')}/> : null}
        

        <button
          type="button"
          className="md-topbar-collapse-btn"
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expandir barra superior' : 'Recolher barra superior'}
          title={collapsed ? 'Expandir barra superior' : 'Recolher barra superior'}
          onClick={toggleCollapsed}
        >
          {collapsed ? (
            <ChevronDown className="md-topbar-collapse-icon" aria-hidden="true" />
          ) : (
            <ChevronUp className="md-topbar-collapse-icon" aria-hidden="true" />
          )}
          <span className="md-topbar-collapse-label">
            {collapsed ? 'Expandir' : 'Recolher'}
          </span>
        </button>
      </div>
    </header>
  );
}
