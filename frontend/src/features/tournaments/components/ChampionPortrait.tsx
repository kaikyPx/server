import { useState } from 'react';
import type { TournamentHubSummaryResponse } from '../types/tournaments.types';
type Champion = NonNullable<TournamentHubSummaryResponse['champions']>[number];
export function ChampionPortrait({ champion }: { champion: Champion }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = champion.avatarUrl;
  return (
    <div className="tc-champion-avatar">
      <div className="md-avatar-portrait" data-md-frame={champion.frameKey || undefined}>
        {url && failedUrl !== url ? (
          <img className="avatar-image" src={url} alt={`Avatar de ${champion.username}`} loading="lazy" onError={() => setFailedUrl(url)} />
        ) : (
          <span className="tc-champion-initial" role="img" aria-label={`Avatar de ${champion.username}`}>{String(champion.username || 'D').slice(0, 1).toUpperCase()}</span>
        )}
      </div>
    </div>
  );
}
