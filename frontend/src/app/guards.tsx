import { Navigate, Outlet } from 'react-router';
import { useAdminAccess, useSession } from '@/features/auth/hooks/useSession';
import { PageLoader } from '@/components/shared/PageLoader';

export function RequireAuth() {
  const { data: user, isPending } = useSession();

  if (isPending) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace />;

  return <Outlet />;
}

export function RequireAdmin() {
  const { data: user, isPending: sessionPending } = useSession();
  const { data: isAdmin, isPending: adminPending } = useAdminAccess(Boolean(user));

  if (sessionPending || (user && adminPending)) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (!isAdmin) return <Navigate to="/" replace />;

  return <Outlet />;
}
