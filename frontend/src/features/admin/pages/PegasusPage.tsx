import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useLegacyStylesheets } from '@/lib/legacyStyles';
import { PEGASUS_TABS, type PegasusTabId } from '@/features/admin/types/admin.types';
import { PageLoader } from '@/components/shared/PageLoader';
import { adminFeedback } from '@/features/admin/utils/adminFeedback';

const InitialAccountsTab = lazy(() => import('@/features/admin/tabs/InitialAccountsTab'));
const LaunchResetTab = lazy(() => import('@/features/admin/tabs/LaunchResetTab'));
const OverviewTab = lazy(() => import('@/features/admin/tabs/OverviewTab'));
const LiveMonitorTab = lazy(() => import('@/features/admin/tabs/LiveMonitorTab'));
const AnalyticsTab = lazy(() => import('@/features/admin/tabs/AnalyticsTab'));
const PlayersTab = lazy(() => import('@/features/admin/tabs/PlayersTab'));
const RaritiesTab = lazy(() => import('@/features/admin/tabs/RaritiesTab'));
const BanlistTab = lazy(() => import('@/features/admin/tabs/BanlistTab'));
const TournamentsTab = lazy(() => import('@/features/admin/tabs/TournamentsTab'));
const SeasonsTab = lazy(() => import('@/features/admin/tabs/SeasonsTab'));
const ShopFeaturedTab = lazy(() => import('@/features/admin/tabs/ShopFeaturedTab'));
const ShopStructuresTab = lazy(() => import('@/features/admin/tabs/ShopStructuresTab'));
const ShopPacksTab = lazy(() => import('@/features/admin/tabs/ShopPacksTab'));
const ShopSingleSalesTab = lazy(() => import('@/features/admin/tabs/ShopSingleSalesTab'));
const DiamondShopTab = lazy(() => import('@/features/admin/tabs/DiamondShopTab'));
const FinanceTab = lazy(() => import('@/features/admin/tabs/FinanceTab'));
const CosmeticsTab = lazy(() => import('@/features/admin/tabs/CosmeticsTab'));
const StarterDecksTab = lazy(() => import('@/features/admin/tabs/StarterDecksTab'));
const BattlePassTab = lazy(() => import('@/features/admin/tabs/BattlePassTab'));
const PantheonTab = lazy(() => import('@/features/admin/tabs/PantheonTab'));
const SecretMissionsTab = lazy(() => import('@/features/admin/tabs/SecretMissionsTab'));
const RewardMailTab = lazy(() => import('@/features/admin/tabs/RewardMailTab'));
const MissionsTab = lazy(() => import('@/features/admin/tabs/MissionsTab'));
const ClanMissionsTab = lazy(() => import('@/features/admin/tabs/ClanMissionsTab'));
const BotsTab = lazy(() => import('@/features/admin/tabs/BotsTab'));
const DailyNewsTab = lazy(() => import('@/features/admin/tabs/DailyNewsTab'));
const SiteManagerTab = lazy(() => import('@/features/admin/tabs/SiteManagerTab'));

export interface PegasusContextValue {
  activeTab: PegasusTabId;
  setGlobalMessage: (message: string, isError?: boolean) => void;
  setServerTime: (label: string) => void;
}

const PegasusContext = createContext<PegasusContextValue>({
  activeTab: 'overview',
  setGlobalMessage: () => {},
  setServerTime: () => {},
});

export function usePegasusContext() {
  return useContext(PegasusContext);
}

function renderTab(tab: PegasusTabId) {
  switch (tab) {
    case 'initial-accounts':
      return <InitialAccountsTab />;
    case 'launch-reset':
      return <LaunchResetTab />;
    case 'bots':
      return <BotsTab />;
    case 'overview':
      return <OverviewTab />;
    case 'live':
      return <LiveMonitorTab />;
    case 'analytics':
      return <AnalyticsTab />;
    case 'players':
      return <PlayersTab />;
    case 'rarities':
      return <RaritiesTab />;
    case 'banlist':
      return <BanlistTab />;
    case 'tournaments':
      return <TournamentsTab />;
    case 'seasons':
      return <SeasonsTab />;
    case 'shop-featured':
      return <ShopFeaturedTab />;
    case 'shop-structures':
      return <ShopStructuresTab />;
    case 'shop-packs':
      return <ShopPacksTab />;
    case 'cosmetics':
      return <CosmeticsTab />;
    case 'starter-decks':
      return <StarterDecksTab />;
    case 'battle-pass':
      return <BattlePassTab />;
    case 'pantheon':
      return <PantheonTab />;
    case 'secret-missions':
      return <SecretMissionsTab />;
    case 'reward-mail':
      return <RewardMailTab />;
    case 'missions':
      return <MissionsTab />;
    case 'clan-missions':
      return <ClanMissionsTab />;
    case 'diamond-shop':
      return <DiamondShopTab />;
    case 'finance':
      return <FinanceTab />;
    case 'shop-single-sales':
      return <ShopSingleSalesTab />;
    case 'daily-news':
      return <DailyNewsTab />;
    case 'site':
      return <SiteManagerTab />;
  }
}

export default function PegasusPage() {
  useLegacyStylesheets('admin', 'Central de Comando — MetaDuel');
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<PegasusTabId>('overview');
  const [serverTime, setServerTime] = useState<string>('Dados atualizados');

  // Resultado das ações do painel sai como toast (lib/toast), igual ao resto do site.
  const setGlobalMessage = useCallback((text: string, isError = false) => {
    adminFeedback(text, isError);
  }, []);

  const selectTab = useCallback((tab: PegasusTabId) => {
    setActiveTab(tab);
  }, []);

  const handleRefresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['admin'] });
    void qc.invalidateQueries({ queryKey: ['rarities'] });
    if (activeTab === 'rarities') {
      const frame = document.getElementById('rarity-frame') as HTMLIFrameElement | null;
      frame?.contentWindow?.location.reload();
    }
  }, [qc, activeTab]);

  const contextValue = useMemo<PegasusContextValue>(
    () => ({
      activeTab,
      setGlobalMessage,
      setServerTime,
    }),
    [activeTab, setGlobalMessage],
  );

  return (
    <PegasusContext.Provider value={contextValue}>
      <div className="admin-shell">
        <aside className="sidebar">
          <div className="brand">
            <img
              className="admin-silver-logo"
              src="/assets/identity/metaduel-logo-prata-transparente.png"
              alt="MetaDuel TCG Online"
            />
            <div>
              <small>ARQUIVO DOS FARAÓS</small>
              <strong>
                CENTRAL <span>PEGASUS</span>
              </strong>
              <em>Administração da arena</em>
            </div>
          </div>
          <div className="section-label">CONTROLE DO REINO</div>
          <nav aria-label="Seções da administração">
            {PEGASUS_TABS.map((tab) => {
              const selected = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`nav-tab${selected ? ' selected' : ''}`}
                  data-panel={tab.id}
                  aria-current={selected ? 'page' : undefined}
                  onClick={() => selectTab(tab.id)}
                >
                  <span>{tab.symbol}</span> {tab.label}
                </button>
              );
            })}
          </nav>
          <div className="side-footer">
            <div className="secure">
              <span className="secure-dot" /> Acesso administrativo
            </div>
            <Link to="/">← Voltar ao jogo</Link>
          </div>
        </aside>

        <main className="content">
          <header className="topbar">
            <div>
              <small>META DUEL / OPERAÇÕES</small>
              <strong>Centro de Comando</strong>
            </div>
            <div className="top-actions">
              <span id="server-time">{serverTime}</span>
              <button id="refresh" type="button" className="secondary" onClick={handleRefresh}>
                ↻ Atualizar
              </button>
            </div>
          </header>

          <Suspense fallback={<PageLoader />}>{renderTab(activeTab)}</Suspense>

          <footer className="content-footer">
            META DUEL · Administração segura · Dados calculados no servidor{' '}
            <span>v0.16.14 · Gestão de Jogadores</span>
          </footer>
        </main>
      </div>
    </PegasusContext.Provider>
  );
}
