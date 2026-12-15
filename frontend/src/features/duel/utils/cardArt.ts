import type { DuelCard } from '@/features/duel/types/duel.types';

/**
 * Arte das cartas em tamanho de tabuleiro.
 *
 * O catálogo guarda a arte grande do YGOPRODeck (421×614). No campo e na mão a carta ocupa
 * ~45–90 px; decodificar dezenas de artes grandes pesa na memória da GPU do celular. A versão
 * `cards_small` (168×246) cobre essas zonas mesmo em tela de alta densidade. O painel da carta
 * (inspetor, dossiê das pilhas) continua com a arte grande.
 *
 * Só URLs do YGOPRODeck no formato conhecido são trocadas; qualquer outra passa intacta.
 */
const YGOPRODECK_FULL = /^(https:\/\/images\.ygoprodeck\.com\/images\/)cards(\/\d+\.jpg)$/;

export function boardCardArt(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.replace(YGOPRODECK_FULL, '$1cards_small$2');
}

/** Falha da arte pequena: tenta a grande; depois, a arte reserva da carta (fichas). */
export function onBoardArtError(img: HTMLImageElement, card: Pick<DuelCard, 'imageUrl' | 'fallbackImageUrl'>): void {
  const full = card.imageUrl ?? '';
  if (full && img.getAttribute('src') !== full) {
    img.src = full;
    return;
  }
  const fallback = card.fallbackImageUrl;
  if (fallback && !img.src.endsWith(fallback)) img.src = fallback;
}
