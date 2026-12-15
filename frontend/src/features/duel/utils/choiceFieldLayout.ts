import type {
  DuelCard,
  DuelChoiceCandidate,
  DuelPlayerState,
  DuelState,
} from '@/features/duel/types/duel.types';

/** Zonas do campo que o recorte de escolha desenha na mesma posição do tabuleiro. */
export type MirrorZone = 'monster' | 'spell' | 'fieldSpell';

export interface MirrorSlot {
  zone: MirrorZone;
  slot: number;
  /** Carta que está na zona (estado público do campo), mesmo que não seja alvo. */
  card: Partial<DuelCard> | null;
  candidate: DuelChoiceCandidate | null;
}

export interface MirrorSide {
  ownerId: number;
  isViewer: boolean;
  playerName: string;
  /** Fileiras na ordem visual do tabuleiro (oponente: magias em cima; você: monstros em cima). */
  rows: Array<{ zone: 'monster' | 'spell'; slots: MirrorSlot[] }>;
  /** Zona de Campo, só quando há carta nela ou ela é alvo. */
  fieldSpell: MirrorSlot | null;
}

export interface ChoiceLayout {
  sides: MirrorSide[];
  /** Candidatos fora do campo (mão, deck, cemitério, ataque direto…): seguem em lista. */
  others: DuelChoiceCandidate[];
}

const FIELD_ZONES: MirrorZone[] = ['monster', 'spell', 'fieldSpell'];

function candidateZone(candidate: DuelChoiceCandidate): MirrorZone | null {
  const zone = candidate.ref?.zone ?? candidate.zone ?? null;
  if (!zone || !FIELD_ZONES.includes(zone as MirrorZone)) return null;
  if (zone !== 'fieldSpell' && !Number.isInteger(Number(candidate.ref?.slot))) return null;
  return zone as MirrorZone;
}

const slotKey = (ownerId: number, zone: MirrorZone, slot: number) => `${ownerId}:${zone}:${zone === 'fieldSpell' ? 0 : slot}`;

function rowFor(
  player: DuelPlayerState | undefined,
  ownerId: number,
  zone: 'monster' | 'spell',
  byKey: Map<string, DuelChoiceCandidate>,
): { zone: 'monster' | 'spell'; slots: MirrorSlot[] } {
  const cards = zone === 'monster' ? player?.field.monsters : player?.field.spells;
  return {
    zone,
    slots: Array.from({ length: 5 }, (_, slot) => {
      const candidate = byKey.get(slotKey(ownerId, zone, slot)) ?? null;
      return { zone, slot, card: cards?.[slot] ?? candidate?.card ?? null, candidate };
    }),
  };
}

/**
 * Separa os candidatos de uma escolha pendente em "recortes" do campo de cada duelista
 * (zonas na mesma posição do tabuleiro) e na lista do que não está no campo.
 */
export function buildChoiceLayout(view: DuelState, candidates: DuelChoiceCandidate[]): ChoiceLayout {
  const byKey = new Map<string, DuelChoiceCandidate>();
  const owners: number[] = [];
  const others: DuelChoiceCandidate[] = [];

  for (const candidate of candidates) {
    const zone = candidateZone(candidate);
    if (!zone) {
      others.push(candidate);
      continue;
    }
    const ownerId = Number(candidate.ref?.ownerId ?? candidate.ownerId);
    byKey.set(slotKey(ownerId, zone, Number(candidate.ref?.slot ?? 0)), candidate);
    if (!owners.includes(ownerId)) owners.push(ownerId);
  }

  const viewerId = Number(view.viewerId);
  // Oponente em cima, você embaixo — como no tabuleiro.
  owners.sort((a, b) => Number(a === viewerId) - Number(b === viewerId));

  const sides = owners.map<MirrorSide>((ownerId) => {
    const player = view.players[String(ownerId)];
    const isViewer = ownerId === viewerId;
    const monsters = rowFor(player, ownerId, 'monster', byKey);
    const spells = rowFor(player, ownerId, 'spell', byKey);
    const fieldCandidate = byKey.get(slotKey(ownerId, 'fieldSpell', 0)) ?? null;
    const fieldCard = player?.field.fieldSpell ?? fieldCandidate?.card ?? null;
    return {
      ownerId,
      isViewer,
      playerName: player?.username || (isViewer ? 'Você' : 'Oponente'),
      rows: isViewer ? [monsters, spells] : [spells, monsters],
      fieldSpell: fieldCard || fieldCandidate ? { zone: 'fieldSpell', slot: 0, card: fieldCard, candidate: fieldCandidate } : null,
    };
  });

  return { sides, others };
}
