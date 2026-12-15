// Formato .ydk (lista de deck padrão de Yu-Gi-Oh!), com as mesmas regras do front legado:
// passcode oficial de 8 dígitos na exportação e erro claro, com o número da linha, na importação.

export interface YdkSections {
  main: number[];
  extra: number[];
  side: number[];
}

type YdkEntry = { cardId: number; quantity: number };

/** Passcode oficial de 8 dígitos; devolve os zeros à esquerda perdidos no ID numérico. */
export function cardPasscode(cardId: unknown): string {
  const id = Number(cardId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error(`ID inválido ao exportar o deck: ${String(cardId ?? '')}`);
  }
  return String(id).padStart(8, '0');
}

export function exportDeckToYdk(main: YdkEntry[], extra: YdkEntry[], side: YdkEntry[]): string {
  const expand = (list: YdkEntry[]) =>
    list.flatMap((entry) => Array.from({ length: entry.quantity }, () => cardPasscode(entry.cardId)));

  return [
    '#created by MetaDuel',
    '#main',
    ...expand(main),
    '#extra',
    ...expand(extra),
    '!side',
    ...expand(side),
    '',
  ].join('\n');
}

/** Lê um .ydk; lança Error com a linha do problema (carta fora de seção, código inválido, sem #main ou vazio). */
export function parseYdkContent(input: string): YdkSections {
  const text = String(input ?? '').replace(/^﻿/, '');
  const result: YdkSections = { main: [], extra: [], side: [] };
  let current: keyof YdkSections | null = null;
  let foundMain = false;
  let total = 0;

  text.split(/\r?\n/).forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) return;
    const header = line.toLowerCase();
    if (header === '#main') {
      current = 'main';
      foundMain = true;
      return;
    }
    if (header === '#extra') {
      current = 'extra';
      return;
    }
    if (header === '!side') {
      current = 'side';
      return;
    }
    // Metadados e comentários padrão (ex.: "#created by ...") são ignorados.
    if (line.startsWith('#') || line.startsWith('!')) return;
    if (!current) throw new Error(`Linha ${index + 1}: carta fora de uma seção #main, #extra ou !side.`);
    if (!/^\d{1,10}$/.test(line)) throw new Error(`Linha ${index + 1}: código de carta inválido.`);
    const id = Number(line);
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error(`Linha ${index + 1}: ID de carta inválido.`);
    result[current].push(id);
    total += 1;
  });

  if (!foundMain) throw new Error('O arquivo .ydk não contém a seção #main.');
  if (!total) throw new Error('O arquivo .ydk não contém cartas.');
  return result;
}
