import type { DeckSummary } from '@/features/decks/services/decks.service';

/** Mesmo critério do servidor para levar um deck ao duelo: 40–60 no Main e nenhuma carta bloqueada. */
export function isDuelReadyDeck(deck: Pick<DeckSummary, 'mainCount' | 'disabledCount'>): boolean {
  const main = Number(deck.mainCount);
  return main >= 40 && main <= 60 && Number(deck.disabledCount ?? 0) === 0;
}

/** Deck ativo (`is_active`) quando houver; senão o primeiro da lista. */
export function pickDefaultDeck<T extends Pick<DeckSummary, 'id' | 'isActive'>>(decks: readonly T[]): T | null {
  return decks.find((deck) => deck.isActive) ?? decks[0] ?? null;
}
