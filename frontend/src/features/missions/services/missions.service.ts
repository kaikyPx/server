import { apiClient } from '@/lib/api';
import type { RewardDrawnCard, RewardPackPresentation } from '../components/reward-opening';

export interface MissionRewardDetail {
  coins?: number;
  diamonds?: number;
  chips?: number;
  packSlug?: string | null;
  packQuantity?: number;
  randomCards?: Array<{ quantity: number; rarity: string }>;
  cosmetics?: string[];
  cards?: Array<{ cardId?: number; quantity: number }>;
}

export interface MissionRewardVisual {
  type?: string;
  label?: string;
  imageUrl?: string;
  quantity?: number;
}

export interface MissionProgressItem {
  id: number;
  title: string;
  description?: string;
  cadence: 'daily' | 'weekly' | 'monthly';
  metric?: string;
  progress: number;
  target: number;
  completed?: boolean;
  ready?: boolean;
  claimed?: boolean;
  canClaim?: boolean;
  rewardCoins?: number;
  rewardDiamonds?: number;
  reward?: MissionRewardDetail;
  rewardVisuals?: MissionRewardVisual[];
}

export interface DailyLoginStatusResponse {
  ok: boolean;
  today: string;
  claimedToday: boolean;
  lastClaimedDay: number;
  nextDay: number;
  cycle: number;
  calendar: Array<{
    day: number;
    coins?: number;
    diamonds?: number;
    packSlug?: string | null;
    label?: string;
  }>;
}

export function fetchMissions() {
  return apiClient.get<{ ok: boolean; missions: MissionProgressItem[] }>('/api/missions', {
    cache: 'no-store',
  });
}

export function claimMission(id: number) {
  return apiClient.post<{ ok: boolean; title?: string; message?: string; reward?: MissionRewardDetail; packCards?: RewardDrawnCard[]; randomCardResults?: RewardDrawnCard[]; packPresentation?: RewardPackPresentation | null }>(
    `/api/missions/${id}/claim`,
  );
}

export function fetchDailyLoginStatus() {
  return apiClient.get<DailyLoginStatusResponse>('/api/daily-rewards/status', {
    cache: 'no-store',
  });
}

export function claimDailyLoginReward() {
  return apiClient.post<{ ok: boolean; message?: string }>('/api/daily-rewards/claim');
}
