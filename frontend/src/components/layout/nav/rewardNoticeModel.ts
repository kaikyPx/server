import type { MissionProgressItem } from '@/features/missions/services/missions.service';
import type { PassStatus } from '@/features/battle-pass/model';

export type RewardNotices = { missions: boolean; pass: boolean };
export const NO_REWARD_NOTICES: RewardNotices = { missions: false, pass: false };

export function hasMissionReward(missions: readonly MissionProgressItem[] | undefined): boolean {
  return !!missions?.some(m => !m.claimed && Boolean(m.ready ?? m.canClaim ?? (Number.isFinite(Number(m.progress)) && Number(m.progress) >= Math.max(1, Number(m.target) || 1))));
}

export function hasPassReward(data: PassStatus | undefined): boolean {
  const pass = data?.pass;
  if (!data || !pass || !pass.published || data.serverNow < pass.starts || data.serverNow >= pass.ends) return false;
  const level = data.level ?? 0;
  if (level < 100 && pass.missions.some(m => m.ready && !m.claimed && (m.periodEnds == null || m.periodEnds > data.serverNow))) return true;
  return pass.levels.some(l => l.level <= level && ((!!l.free && !data.claims?.includes(`${l.level}:free`)) || (!!data.premium && !!l.premium && !data.claims?.includes(`${l.level}:premium`))));
}

export function hasNavReward(to: string, notices: RewardNotices): boolean {
  return to === '/missoes' ? notices.missions : to === '/passe' ? notices.pass : false;
}
