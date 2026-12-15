import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { tierForRating } from '@/lib/rankTiers';
import { usePlayerAppearance } from '@/components/shared/cosmetics/cosmeticAppearance.store';
import type { JankenPlayer } from '@/features/duel/types/duel.types';

interface DuelPresenceOpponentProps {
  opponent: JankenPlayer | null;
  compact?: boolean;
}

/** Retrato do adversário com moldura, cor do nome e patente. */
export function DuelPresenceOpponent({ opponent, compact = false }: DuelPresenceOpponentProps) {
  const look = usePlayerAppearance(opponent?.id);
  const name = opponent?.username || 'Duelista';
  const rating = opponent?.rating ?? null;
  const tier = rating != null ? tierForRating(rating) : null;

  return (
    <div className={`md-presence-opponent${compact ? ' is-compact' : ''}`}>
      <span className="md-avatar-portrait md-presence-avatar" data-md-frame={look?.frame_key || undefined}>
        {opponent?.avatarUrl ? (
          <img className="avatar-image" src={opponent.avatarUrl} alt="" />
        ) : (
          name.slice(0, 1).toUpperCase()
        )}
      </span>
      <div className="md-presence-opponent-info">
        {compact ? null : <span className="md-presence-label">ADVERSÁRIO</span>}
        <strong>
          <span data-md-cosmetic-color={look?.nickname_color || undefined}>{<PlayerName name={name} userId={opponent?.id}/>}</span>
        </strong>
        {tier && !compact ? (
          <small className="md-presence-rank">
            <img src={tier.image} alt="" loading="lazy" decoding="async" />
            {tier.name} · {Number(rating).toLocaleString('pt-BR')} pts
          </small>
        ) : null}
      </div>
    </div>
  );
}
