/**
 * Comparação de props para os pedaços memoizados do tabuleiro.
 *
 * O servidor manda o estado inteiro a cada jogada, com objetos de carta novos mesmo quando nada
 * mudou nelas. Comparar por referência faria toda zona redesenhar a cada estado; comparar pelo
 * conteúdo deixa redesenhar só a zona que mudou. Valores pequenos (refs de zona) também vão por
 * conteúdo, porque são recriados a cada render.
 */

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Mesma carta para efeito de desenho (mesmos campos com os mesmos valores). */
export function sameCardView(a: object | null | undefined, b: object | null | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((key) => sameValue(left[key], right[key]));
}

/**
 * Comparador para `memo`: props rasas por referência, exceto as listadas, que vão por conteúdo.
 * Callbacks precisam ser estáveis (ver useBoardHandlers) para o memo valer.
 */
export function equalProps<P extends object>(...byContent: Array<keyof P>) {
  const content = new Set<keyof P>(byContent);
  return (prev: Readonly<P>, next: Readonly<P>): boolean => {
    const keys = Object.keys(next) as Array<keyof P>;
    if (keys.length !== Object.keys(prev).length) return false;
    return keys.every((key) =>
      content.has(key) ? sameCardView(prev[key] as object, next[key] as object) || sameValue(prev[key], next[key]) : Object.is(prev[key], next[key]),
    );
  };
}
