import { useEffect, useLayoutEffect } from "react";

export type LegacyStyleGroup = "login" | "legal" | "app" | "admin" | "rarities";

const GROUP_STYLESHEETS: Record<LegacyStyleGroup, readonly string[]> = {
  login: [
    "/css/login.css?v=0.16.14",
    "/css/egyptian-ascension-auth.css?v=0.16.14",
    "/css/metaduel-identity.css?v=0.16.14",
    "/css/login-arena-theme.css?v=0.16.14",
    "/css/temple-site-theme-01595.css?v=0.16.14",
    "/css/temple-imperial-ui.css?v=0.16.14",
    "/css/responsive-type-01600.css?v=0.16.14",
    "/css/obsidian-silver-01624.css?v=0.16.26",
    "/css/portfolio-arena-01628.css?v=0.16.28",
    "/css/password-recovery-01675.css?v=0.16.75",
    "/css/legal-pages-01697.css?v=0.16.97",
  ],
  legal: ["/css/legal-pages-01697.css?v=0.16.97"],
  app: [
    "/css/metaduel-base-016128.css?v=0.16.128",
    "/api/cosmetics/skin.css?v=0.16.161",
    "/css/metaduel-extended-016128.css?v=0.16.206",
    "/css/duel-performance-016128.css?v=0.16.128",
    "/css/duel-menu-016129.css?v=0.16.129",
    "/css/duel-reconnection-016131.css?v=0.16.131",
    "/css/economy-history-016132.css?v=0.16.132",
    "/css/deckbuilder-advanced-016133.css?v=0.16.133",
    "/css/competitive-016134.css?v=0.16.134",
    "/css/competitive-seasons-016141.css?v=0.16.141",
    "/css/tournaments-enhanced-016135.css?v=0.16.135",
    "/css/tournament-circuit-016153.css?v=0.16.160",
    "/css/profile-editor-016137.css?v=0.16.137",
    "/css/duel-landscape-stability-016139.css?v=0.16.206",
    "/css/diamond-pix-016145.css?v=0.16.145",
    "/css/clan-center-016147.css?v=0.16.151",
    "/css/pack-opening.css?v=0.16.159",
    "/css/cosmetics-store-016161.css?v=0.16.163",
    "/css/duel-banished-zones-016166.css?v=0.16.166",
    "/css/duel-banished-mobile-layout-016167.css?v=0.16.167",
    "/css/duel-result-ceremony-016168.css?v=0.16.168",
    "/css/duel-janken-turn-016169.css?v=0.16.169",
    "/css/duel-result-square-portraits-016170.css?v=0.16.170",
    "/css/duel-desktop-layout-016171.css?v=0.16.180",
    "/css/duel-phase-banner-016172.css?v=0.16.173",
    "/css/duel-card-motion-016175.css?v=0.16.178",
    "/css/duel-icons-016181.css?v=0.16.184",
    "/css/duel-prompts-016185.css?v=0.16.185",
    "/css/duel-default-playmat-016186.css?v=0.16.186",
    "/css/duel-mobile-landscape-016187.css?v=0.16.207-cosmetics1",
    "/css/duel-result-mobile-016188.css?v=0.16.207",
    "/css/duel-modals-landscape-016189.css?v=0.16.189",
    "/css/duel-mobile-portrait-016190.css?v=0.16.206",
    "/css/duel-mobile-performance.css?v=2",
  ],
  admin: [
    "/css/admin-console.css?v=0.16.14",
    "/css/admin-site-content.css?v=0.16.14",
    "/css/admin-home-banners.css?v=0.16.14",
    "/css/temple-imperial-admin.css?v=0.16.14",
    "/css/responsive-admin-type-01600.css?v=0.16.14",
    "/css/admin-shop-featured.css?v=0.16.14",
    "/css/admin-shop-structures.css?v=0.16.14",
    "/css/admin-structures-media-016125.css?v=0.16.125",
    "/css/admin-shop-single-sales.css?v=0.16.127",
    "/css/admin-shop-prices-016127.css?v=0.16.127",
    "/css/admin-finance-016132.css?v=0.16.132",
    "/css/admin-tournaments-enhanced-016135.css?v=0.16.135",
    "/css/admin-tournament-circuit-016153.css?v=0.16.160",
    "/css/admin-tournament-trophies-016155.css?v=0.16.155",
    "/css/admin-analytics-016136.css?v=0.16.136",
    "/css/admin-seasons-016141.css?v=0.16.141",
    "/css/admin-shop-packs.css?v=0.16.17",
    "/css/admin-players.css?v=0.16.75",
    "/css/obsidian-silver-01624.css?v=0.16.26",
    "/css/admin-ux-01627.css?v=0.16.27",
    "/css/admin-cosmetics-01633.css?v=0.16.33",
    "/css/personalizacao-chat-016103.css?v=0.16.103",
    "/css/admin-missions-01637.css?v=0.16.39",
    "/css/admin-clan-missions-016152.css?v=0.16.152",
    "/css/admin-starter-decks-01641.css?v=0.16.41",
    "/css/admin-section-heroes-01643.css?v=0.16.43&cover=01644",
    "/css/admin-live-01652.css?v=0.16.52",
  ],
  rarities: [
    "/css/rarity-editor.css?v=0.16.14",
    "/css/temple-imperial-rarities.css?v=0.16.14",
    "/css/responsive-rarities-type-01600.css?v=0.16.14",
    "/css/obsidian-silver-01624.css?v=0.16.26",
  ],
};

const GROUP_BODY_CLASS: Record<LegacyStyleGroup, string> = {
  login: "login-page",
  legal: "legal-page",
  app: "",
  admin: "obsidian-admin",
  rarities: "obsidian-rarity",
};

const GROUP_BASE_CLASSES = [
  "login-page",
  "legal-page",
  "obsidian-admin",
  "obsidian-rarity",
];

let activeGroup: LegacyStyleGroup | null = null;

function applyLegacyStylesheets(group: LegacyStyleGroup) {
  if (typeof document === "undefined") return;

  for (const cls of GROUP_BASE_CLASSES) {
    document.body.classList.remove(cls);
  }
  const targetBodyClass = GROUP_BODY_CLASS[group];
  if (targetBodyClass) {
    document.body.classList.add(targetBodyClass);
  }

  if (activeGroup === group) return;

  const hrefs = GROUP_STYLESHEETS[group];
  const wanted = new Set<string>(hrefs);

  // Sai o que é de outro grupo e as versões antigas (?v= anterior) do grupo atual.
  const existing = document.head.querySelectorAll<HTMLLinkElement>(
    "link[data-legacy-group]",
  );
  existing.forEach((node) => {
    if (
      node.dataset.legacyGroup !== group ||
      !wanted.has(node.dataset.legacyHref ?? "")
    ) {
      node.remove();
    }
  });

  const present = new Map(
    Array.from(
      document.head.querySelectorAll<HTMLLinkElement>(
        `link[data-legacy-group="${group}"]`,
      ),
    ).map((n) => [n.dataset.legacyHref, n] as const),
  );

  // Mantém a ordem da lista (a cascata depende dela): cada folha nova entra logo depois da anterior.
  let previous: HTMLLinkElement | null = null;
  for (const href of hrefs) {
    const current = present.get(href);
    if (current) {
      previous = current;
      continue;
    }
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.dataset.legacyGroup = group;
    link.dataset.legacyHref = href;
    if (href.includes("pack-opening.css")) {
      link.dataset.metaduelPackOpening = "active";
    }
    if (previous) previous.after(link);
    else document.head.appendChild(link);
    previous = link;
  }

  activeGroup = group;
}

// Em desenvolvimento a lista muda sem o grupo mudar: o hot-reload reaplica o grupo ativo para
// anexar as folhas novas. Sem isso, um CSS recém-listado só entrava depois de recarregar a página.
// O grupo ativo vem dos próprios links: o Vite reavalia este módulo sem chamar o dispose dele
// (só o do componente que aceita a atualização), então o estado do módulo antigo se perde.
if (import.meta.hot && typeof document !== "undefined") {
  const currentGroup = document.head.querySelector<HTMLLinkElement>(
    "link[data-legacy-group]",
  )?.dataset.legacyGroup as LegacyStyleGroup | undefined;
  if (currentGroup && currentGroup in GROUP_STYLESHEETS)
    applyLegacyStylesheets(currentGroup);
}

export function useLegacyStylesheets(group: LegacyStyleGroup, title?: string) {
  useLayoutEffect(() => {
    applyLegacyStylesheets(group);
  }, [group]);

  useEffect(() => {
    if (title) {
      document.title = title;
    }
  }, [title]);
}

export function useClearLegacyStylesheets(title?: string) {
  useLayoutEffect(() => {
    if (typeof document === "undefined") return;
    for (const cls of GROUP_BASE_CLASSES) {
      document.body.classList.remove(cls);
    }
    const existing = document.head.querySelectorAll<HTMLLinkElement>(
      "link[data-legacy-group]",
    );
    existing.forEach((node) => node.remove());
    activeGroup = null;
  }, []);

  useEffect(() => {
    if (title) {
      document.title = title;
    }
  }, [title]);
}

/** Classe no `<html>` enquanto o componente estiver montado (substitui `html:has(...)` no CSS). */
export function useHtmlClass(className: string, enabled = true) {
  useLayoutEffect(() => {
    if (!className || !enabled) return;
    document.documentElement.classList.add(className);
    return () => {
      document.documentElement.classList.remove(className);
    };
  }, [className, enabled]);
}

export function useBodyClass(className: string, enabled: boolean) {
  useLayoutEffect(() => {
    if (!className) return;
    document.body.classList.toggle(className, enabled);
    return () => {
      document.body.classList.remove(className);
    };
  }, [className, enabled]);
}
