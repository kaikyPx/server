export interface RankTier {
  readonly name: string;
  readonly min: number;
  readonly image: string;
  readonly color: string;
}

export interface RankTierInfo extends RankTier {
  points: number;
  next: number | null;
  nextName: string | null;
  progress: number;
  remaining: number;
}

export const RANK_TIERS: readonly RankTier[] = [
  { name: 'Aprendiz', min: 0, image: '/assets/ranks/aprendiz.webp', color: 'novice' },
  { name: 'Duelista', min: 801, image: '/assets/ranks/duelista.webp', color: 'silver' },
  { name: 'Campeão', min: 2001, image: '/assets/ranks/campeao.webp', color: 'gold' },
  { name: 'Mestre', min: 3501, image: '/assets/ranks/mestre.webp', color: 'diamond' },
  { name: 'Lenda', min: 5001, image: '/assets/ranks/lenda.webp', color: 'legendary' },
  { name: 'Faraó', min: 8001, image: '/assets/ranks/farao.webp', color: 'king' },
];

export function tierForRating(points: number | null | undefined): RankTierInfo {
  const n = Number(points);
  const value = Number.isFinite(n) ? n : 0;
  let index = 0;
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (value >= RANK_TIERS[i].min) {
      index = i;
      break;
    }
  }
  const tier = RANK_TIERS[index];
  const nextTier = RANK_TIERS[index + 1] ?? null;
  const progress = nextTier
    ? Math.max(0, Math.min(100, ((value - tier.min) / (nextTier.min - tier.min)) * 100))
    : 100;
  return {
    ...tier,
    points: value,
    next: nextTier?.min ?? null,
    nextName: nextTier?.name ?? null,
    progress,
    remaining: nextTier ? Math.max(0, nextTier.min - value) : 0,
  };
}

export function patentForRating(points: number | null | undefined): string {
  return tierForRating(points).name;
}

export function progressPctClass(progress: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(progress / 5) * 5));
  return `pct-${clamped}`;
}
