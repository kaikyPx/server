export function copyIdentity(id: number, name: string, identities?: Record<string, string>): string {
  return identities?.[id] || (name || '').replace(/\s*[([\-–—:]?\s*(?:alternate|alternative|alt)\s*(?:art|artwork|illustration)(?:\s*(?:#|no\.?)?\s*\d+)?[)\]]?\s*$/i, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, ' ').trim().toLowerCase() || `id:${id}`;
}
export function countDeckIdentities(entries: Array<{cardId: number; name: string; quantity: number}>, identities?: Record<string, string>) {
  const totals = new Map<string, number>();
  for (const card of entries) {
    const key = copyIdentity(card.cardId, card.name, identities);
    totals.set(key, (totals.get(key) ?? 0) + card.quantity);
  }
  return totals;
}
export function availableCopies(owned: number, usedPrinting: number, usedIdentity: number, limit: number) {
  return Math.max(0, Math.min(owned - usedPrinting, Math.min(3, limit) - usedIdentity));
}
