import type { DuelCard } from '@/features/duel/types/duel.types';

export const FIELD_SCENES: Readonly<Record<string, string>> = Object.freeze({
  forest: 'forest',
  mountain: 'mountain',
  sogen: 'sogen',
  umi: 'umi',
  wasteland: 'wasteland',
  yami: 'yami',
  gaia_power: 'gaia_power',
  luminous_spark: 'luminous_spark',
  molten_destruction: 'molten_destruction',
  rising_air_current: 'rising_air_current',
  // Cenários equivalentes provisórios para cartas sem arte própria dedicada
  umiiruka: 'umi',
  mystic_plasma_zone: 'yami',
});

const LOCALIZED_SCENES: Readonly<Record<string, string>> = Object.freeze({
  floresta: 'forest',
  montanha: 'mountain',
  prado: 'sogen',
  terreno_baldio: 'wasteland',
  terra_desolada: 'wasteland',
  poder_de_gaia: 'gaia_power',
  faisca_luminosa: 'luminous_spark',
  destruicao_derretida: 'molten_destruction',
  corrente_de_ar_ascendente: 'rising_air_current',
  zona_de_plasma_mistico: 'mystic_plasma_zone',
});

function normalizeSceneName(value: unknown): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Resolve a chave do cenário de fundo correspondente à Magia de Campo ativa (face-up).
 * Retorna string vazia se não houver carta ativa ou não houver cenário mapeado.
 */
export function sceneForFieldCard(card: DuelCard | null | undefined): string {
  if (!card || card.hidden || card.faceDown || card.activated === false) return '';
  const names = [card.name, card.namePtBr, card.namePTBR, card.localizedName, card.name_pt_br];
  for (const name of names) {
    if (!name) continue;
    const key = normalizeSceneName(name);
    const localized = LOCALIZED_SCENES[key];
    const scene = FIELD_SCENES[key] || (localized ? FIELD_SCENES[localized] : '');
    if (scene) return scene;
  }
  const id = Number(card.id ?? card.cardId ?? card.card_id);
  if (id === 59197169) return 'yami';
  if (id === 45778932) return 'rising_air_current';
  return '';
}
