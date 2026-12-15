'use strict';
// Ordenação visual canônica dos decks salvos. Compartilhada pelo navegador e pelo servidor.
// Mantém todas as cópias e não interfere na ordem aleatória do deck durante o duelo.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MetaDuelDeckOrder = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

  function deckCardGroup(card) {
    const type = String(card?.type ?? card?.card_type ?? '').toLowerCase();
    const frame = String(card?.frameType ?? card?.frame_type ?? '').toLowerCase();
    // Magias e Armadilhas devem vir após todos os monstros.
    if (/spell|magia/.test(type) || frame === 'spell') return 2;
    if (/trap|armadilha/.test(type) || frame === 'trap') return 3;
    // Apenas Monstros Normais: rituais, fusões, espíritos e monstros
    // de efeito permanecem no segundo grupo, inclusive os sem ATK/DEF.
    if (/\bnormal monster\b|\bmonstro normal\b/.test(type) || frame === 'normal') return 0;
    return 1;
  }

  function sortDeckCards(cards) {
    return [...(Array.isArray(cards) ? cards : [])].sort((a, b) =>
      deckCardGroup(a) - deckCardGroup(b)
      || collator.compare(String(a?.name || ''), String(b?.name || ''))
      || Number(a?.id ?? a?.cardId ?? 0) - Number(b?.id ?? b?.cardId ?? 0));
  }

  function sortDeckSections(cards) {
    return {
      ...cards,
      main: sortDeckCards(cards?.main),
      // O Side Deck recebe a mesma organização; o Extra Deck mantém sua ordem própria.
      extra: [...(Array.isArray(cards?.extra) ? cards.extra : [])],
      side: sortDeckCards(cards?.side)
    };
  }

  return Object.freeze({ deckCardGroup, sortDeckCards, sortDeckSections });
});
