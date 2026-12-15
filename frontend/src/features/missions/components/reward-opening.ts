import type { OpenedPackCard, ShopPack } from '../../shop/services/shop.service';

export interface RewardDrawnCard {
  id?: number;
  cardId?: number;
  name?: string | null;
  rarity: string;
  imageUrl?: string | null;
}
export interface RewardPackPresentation {
  id?: number | null;
  slug?: string | null;
  name?: string | null;
  coverImage?: string | null;
  cardsPerPack?: number | null;
  quantity?: number;
}
export interface RewardOpeningStep {
  pack: ShopPack | null;
  name: string;
  quantity: number;
  cardsPerPack?: number;
  cards: OpenedPackCard[];
  randomCards: boolean;
}

function normalizeCards(cards: readonly RewardDrawnCard[]): OpenedPackCard[] {
  return cards.map(card => ({
    id: Number(card.id ?? card.cardId),
    name: card.name || `Carta #${card.id ?? card.cardId}`,
    rarity: card.rarity,
    imageUrl: card.imageUrl,
  })).filter(card => Number.isSafeInteger(card.id) && card.id > 0);
}

// Presentation only: never draw, charge, or claim from here. Preserve order and duplicates.
export function buildRewardOpening(
  pack: RewardPackPresentation | null,
  packCards: readonly RewardDrawnCard[] = [],
  randomCards: readonly RewardDrawnCard[] = [],
): RewardOpeningStep[] {
  const steps: RewardOpeningStep[] = [];
  const dealt = normalizeCards(packCards);
  if (dealt.length) {
    const quantity = Math.max(1, Math.floor(Number(pack?.quantity) || 1));
    const supplied = Number(pack?.cardsPerPack || 0);
    const inferred = dealt.length / quantity;
    const cardsPerPack = supplied > 0 ? supplied : inferred;
    const name = pack?.name || 'Booster recebido';
    steps.push({
      pack: { id: Number(pack?.id || 0), slug: pack?.slug || '', name,
        coverImage: pack?.coverImage, priceCoins: 0, cardsPerPack },
      name, quantity, cardsPerPack, cards: dealt, randomCards: false,
    });
  }
  const random = normalizeCards(randomCards);
  if (random.length) steps.push({ pack: null, name: 'Cartas aleatórias', quantity: 1,
    cards: random, randomCards: true });
  return steps;
}
