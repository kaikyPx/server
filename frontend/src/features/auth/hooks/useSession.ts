import { useQuery } from '@tanstack/react-query';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { fetchAdminAccess, fetchSession } from '@/features/auth/services/auth.service';

export function useSession() {
  return useQuery({
    queryKey: queryKeys.auth.session,
    queryFn: fetchSession,
    staleTime: CACHE_TIMES.USER.staleTime,
    gcTime: CACHE_TIMES.USER.gcTime,
    retry: false,
  });
}

export function useAdminAccess(enabled = true) {
  return useQuery({
    queryKey: queryKeys.admin.access,
    queryFn: fetchAdminAccess,
    enabled,
    staleTime: CACHE_TIMES.USER.staleTime,
    gcTime: CACHE_TIMES.USER.gcTime,
    retry: false,
  });
}
