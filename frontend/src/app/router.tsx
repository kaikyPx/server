import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { GameShellLayout } from '@/app/layouts/GameShellLayout';
import { RequireAdmin, RequireAuth } from '@/app/guards';
import { PageLoader } from '@/components/shared/PageLoader';
import { MigrationPlaceholder } from '@/components/shared/MigrationPlaceholder';
import { RouteErrorBoundary } from '@/components/shared/RouteErrorBoundary';

const LoginPage = lazy(() => import('@/features/auth/pages/LoginPage'));
const TermsPage = lazy(() => import('@/features/legal/pages/TermsPage'));
const PrivacyPage = lazy(() => import('@/features/legal/pages/PrivacyPage'));
const RulesPage = lazy(() => import('@/features/legal/pages/RulesPage'));
const RaritiesPage = lazy(() => import('@/features/rarities/pages/RaritiesPage'));
const PegasusPage = lazy(() => import('@/features/admin/pages/PegasusPage'));

// Fase 3 — Shell, Consulta, Social e Progressão
const HomePage = lazy(() => import('@/features/home/pages/HomePage'));
const ProfilePage = lazy(() => import('@/features/profile/pages/ProfilePage'));
const PantheonPage = lazy(() => import('@/features/pantheon/PantheonPage'));
const RankingPage = lazy(() => import('@/features/ranking/pages/RankingPage'));
const BattlePassPage = lazy(() => import('@/features/battle-pass/BattlePassPage'));
const RewardMailPage = lazy(() => import('@/features/reward-mail/RewardMailPage'));
const MissionsPage = lazy(() => import('@/features/missions/pages/MissionsPage'));
const CollectionPage = lazy(() => import('@/features/collection/pages/CollectionPage'));
const CatalogPage = lazy(() => import('@/features/collection/pages/CatalogPage'));
const ChatPage = lazy(() => import('@/features/chat/pages/ChatPage'));
const ClansPage = lazy(() => import('@/features/clans/pages/ClansPage'));

// Fase 4 — Loja, Torneios e Deck Builder
const ShopPage = lazy(() => import('@/features/shop/pages/ShopPage'));
const DiamondsPage = lazy(() => import('@/features/diamonds/pages/DiamondsPage'));
const TournamentsPage = lazy(() => import('@/features/tournaments/pages/TournamentsPage'));
const DecksPage = lazy(() => import('@/features/decks/pages/DecksPage'));
const InventoryHubPage = lazy(() => import('@/features/inventory/pages/InventoryHubPage'));
const InventoryCosmeticsPage = lazy(() => import('@/features/inventory/pages/InventoryCosmeticsPage'));

// Fase 5 — Arena de Duelos em Tempo Real
const DuelPage = lazy(() => import('@/features/duel/pages/DuelPage'));
const DuelTestPage = lazy(() => import('@/features/duel/pages/DuelTestPage'));

function withSuspense(node: ReactNode) {
  return <Suspense fallback={<PageLoader />}>{node}</Suspense>;
}

const router = createBrowserRouter([
  {
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        path: '/login',
        element: withSuspense(<LoginPage />),
      },
      {
        path: '/termos',
        element: withSuspense(<TermsPage />),
      },
      {
        path: '/privacidade',
        element: withSuspense(<PrivacyPage />),
      },
      {
        path: '/regras',
        element: withSuspense(<RulesPage />),
      },
      {
        element: <RequireAdmin />,
        children: [
          {
            path: '/pegasus',
            element: withSuspense(<PegasusPage />),
          },
          {
            path: '/raridades',
            element: withSuspense(<RaritiesPage />),
          },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <GameShellLayout />,
            children: [
              { path: '/', element: withSuspense(<HomePage />) },
              { path: '/perfil', element: withSuspense(<ProfilePage variant="v2" />) },
              { path: '/perfil/:id', element: withSuspense(<ProfilePage variant="v2" />) },
              { path: '/perfil2', element: withSuspense(<ProfilePage variant="v2" />) },
              { path: '/perfil2/:id', element: withSuspense(<ProfilePage variant="v2" />) },
              { path: '/profile/:id', element: withSuspense(<ProfilePage variant="v2" />) },
              { path: '/ranking', element: withSuspense(<RankingPage />) },
              { path: '/pantheon', element: withSuspense(<PantheonPage />) },
              { path: '/passe', element: withSuspense(<BattlePassPage />) },
              { path: '/missoes', element: withSuspense(<MissionsPage />) },
              { path: '/recompensas', element: withSuspense(<RewardMailPage />) },
              { path: '/colecao', element: withSuspense(<CollectionPage />) },
              { path: '/cartas', element: withSuspense(<CatalogPage />) },
              { path: '/chat', element: withSuspense(<ChatPage />) },
              { path: '/clans', element: withSuspense(<ClansPage />) },
              { path: '/loja', element: withSuspense(<ShopPage />) },
              { path: '/diamantes', element: withSuspense(<DiamondsPage />) },
              { path: '/torneios', element: withSuspense(<TournamentsPage />) },
              { path: '/decks', element: withSuspense(<DecksPage />) },
              { path: '/inventario', element: withSuspense(<InventoryHubPage />) },
              { path: '/inventario/cosmeticos', element: withSuspense(<InventoryCosmeticsPage />) },
              { path: '/duelo', element: withSuspense(<DuelPage />) },
              { path: '/duelo-teste', element: withSuspense(<DuelTestPage />) },
            ],
          },
        ],
      },
      {
        path: '*',
        element: (
          <MigrationPlaceholder
            phase="MetaDuel"
            title="Página não encontrada"
            description="O endereço solicitado não existe ou não está disponível."
          />
        ),
      },
    ],
  },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
