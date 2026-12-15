import { useState } from 'react';
import { DuelLobbyContent } from '../components/DuelLobbyView';
import type { DuelHistoryEntry } from '../types/duel.types';

const DEMO_HISTORY: DuelHistoryEntry[] = [
  {
    id: 9001,
    opponentId: null,
    opponentName: 'KaibaBR [NEW]',
    opponentAvatarUrl: null,
    isBot: false,
    result: 'win',
    ranked: true,
    pointsChange: 25,
    finishedAt: new Date(Date.now() - 25 * 60_000).toISOString(),
  },
  {
    id: 9002,
    opponentId: null,
    opponentName: 'DarkYugi [ZTT]',
    opponentAvatarUrl: null,
    isBot: false,
    result: 'loss',
    ranked: true,
    pointsChange: -15,
    finishedAt: new Date(Date.now() - 55 * 60_000).toISOString(),
  },
  {
    id: 9003,
    opponentId: null,
    opponentName: 'PegasusMx [EGO]',
    opponentAvatarUrl: null,
    isBot: false,
    result: 'win',
    ranked: false,
    pointsChange: null,
    finishedAt: new Date(Date.now() - 95 * 60_000).toISOString(),
  },
];

export default function DuelTestPage() {
  const [searching, setSearching] = useState(true);

  return (
    <DuelLobbyContent
      searching={searching}
      searchMessage="Procurando oponente na arena…"
      rankedBotAvailable
      initialSearchMode="ranked"
      demoHistory={DEMO_HISTORY}
      onFindMatch={() => setSearching(true)}
      onCancelMatch={() => setSearching(false)}
    />
  );
}
