import { useState } from 'react';
import type { DuelState } from '@/features/duel/types/duel.types';
import { SternMysticRevealPanel } from '@/features/duel/components/DuelDecisionPanels';

/** Cartas mostradas só a este jogador pelo motor (ex.: Stern Mystic, revelar da mão). */
export function OcgRevealWindow({ view }: { view: DuelState }) {
  const reveal = view.pendingPrivateCardReveal;
  const [expiredId, setExpiredId] = useState('');
  if (!reveal || view.status !== 'active' || expiredId === String(reveal.id)) return null;
  return <SternMysticRevealPanel key={reveal.id} reveal={reveal} onExpire={setExpiredId} />;
}
