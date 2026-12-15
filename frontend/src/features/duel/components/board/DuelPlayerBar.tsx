import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { memo, type KeyboardEvent } from 'react';
import { progressPctClass } from '@/lib/rankTiers';
import { DUEL_ACTION_ICONS } from '@/features/duel/utils/duelIcons';

export interface DuelPlayerBarProps {
  side: 'own' | 'opponent';
  username: string;
  userId?: number;
  avatarUrl?: string | null;
  lifePoints: number;
  frameKey?: string | null;
  nicknameColor?: string | null;
  /** Ataque direto disponível: a barra do adversário vira o alvo (só no lado do oponente). */
  directTarget?: boolean;
  onAttackDirect?: () => void;
}

/** Barra de um jogador: retrato, nome e pontos de vida. Redesenha só quando muda (LP, nome, alvo). */
function DuelPlayerBarView({ side, username, userId, avatarUrl, lifePoints, frameKey, nicknameColor, directTarget = false, onAttackDirect }: DuelPlayerBarProps) {
  const isOpponent = side === 'opponent';
  const lpPct = Math.max(0, Math.min(100, (lifePoints / 8000) * 100));
  const fallbackName = isOpponent ? 'Adversário' : 'Você';
  return (
    <div
      className={`duel-player-bar ${isOpponent ? 'opponent-bar' : 'own-bar'}${directTarget ? ' md-direct-target' : ''}`}
      {...(directTarget ? { role: 'button', tabIndex: 0, 'aria-label': 'Atacar os pontos de vida diretamente', onClick: onAttackDirect, onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onAttackDirect?.(); } } } : {})}
    >
      {directTarget ? (
        <span className="md-zone-mark is-attack" aria-hidden="true">
          <img src={DUEL_ACTION_ICONS.attack} alt="" draggable={false} />
        </span>
      ) : null}
      <div className={`player-avatar ${isOpponent ? 'opponent-avatar' : 'own-avatar'}`} id={`${side}-avatar`}>
        <span className="md-avatar-portrait" data-md-frame={frameKey || undefined}>
          {avatarUrl ? (
            <img className="avatar-image" src={avatarUrl} alt={username || fallbackName} />
          ) : (
            String(username || (isOpponent ? 'A' : 'D')).slice(0, 1).toUpperCase()
          )}
        </span>
      </div>
      <div className="player-ident">
        {/* A cor fica num span interno: `.player-ident strong` do CSS legado usa !important. */}
        <strong id={`${side}-name`}>
          <span data-md-cosmetic-color={nicknameColor || undefined}>{<PlayerName name={username} userId={userId}/>}</span>
        </strong>
        <small>{isOpponent ? 'ADVERSÁRIO' : 'SEU CAMPO'}</small>
      </div>
      <div className="lp-block">
        <small>LIFE POINTS</small>
        <strong id={`${side}-lp`}>{Math.max(0, lifePoints).toLocaleString('pt-BR')}</strong>
        <div className="lp-track">
          <span id={`${side}-lp-bar`} className={progressPctClass(lpPct)} />
        </div>
      </div>
    </div>
  );
}

export const DuelPlayerBar = memo(DuelPlayerBarView);
