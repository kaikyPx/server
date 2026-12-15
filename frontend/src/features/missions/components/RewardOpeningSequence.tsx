import { PackOpeningModal } from '@/features/shop/components/PackOpeningModal';
import type { RewardOpeningStep } from './reward-opening';

export function RewardOpeningSequence({ steps, onAdvance, source }: {
  steps: readonly RewardOpeningStep[];
  onAdvance: () => void;
  source: 'daily' | 'mission' | 'mail';
}) {
  const step = steps[0];
  if (!step) return null;
  return <PackOpeningModal
    key={`${steps.length}-${step.randomCards ? 'random' : 'booster'}`}
    open
    sessionKey={0}
    pack={step.pack}
    packName={step.name}
    quantity={step.quantity}
    cardsPerPack={step.cardsPerPack}
    cards={step.cards}
    dailyReward
    rewardSource={source}
    randomCards={step.randomCards}
    onClose={onAdvance}
  />;
}
