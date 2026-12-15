import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import type { MissionProgressItem } from '@/features/missions/services/missions.service';
import type { PassStatus } from '@/features/battle-pass/model';
import { hasMissionReward, hasPassReward, NO_REWARD_NOTICES, type RewardNotices } from './rewardNoticeModel';
import './reward-notice.css';

// Same cache keys as the existing screens; their claim mutations invalidate these keys.
// Pause polling while the player is in the arena or deck editor.
export function useRewardNotices(userId: number | undefined, enabled: boolean): RewardNotices {
  const active = !!userId && enabled;
  const common = { enabled: active, refetchInterval: 30000, refetchOnWindowFocus: true, staleTime: 0, retry: false } as const;
  const missions = useQuery({ ...common, queryKey: queryKeys.missions.all, queryFn: () => apiClient.get<{ok:boolean; missions: MissionProgressItem[]}>('/api/missions', {cache:'no-store', silentError:true}) });
  const pass = useQuery({ ...common, queryKey: ['battle-pass'], queryFn: () => apiClient.get<PassStatus>('/api/battle-pass', {cache:'no-store', silentError:true}) });
  if (!active) return NO_REWARD_NOTICES;
  return { missions: !missions.isError && hasMissionReward(missions.data?.missions), pass: !pass.isError && hasPassReward(pass.data) };
}

export function RewardNoticeDot({show}: {show:boolean}) {
  return show ? <span className="md-reward-notice-dot" role="img" aria-label="Recompensa disponível para resgate" title="Recompensa disponível para resgate"/> : null;
}
