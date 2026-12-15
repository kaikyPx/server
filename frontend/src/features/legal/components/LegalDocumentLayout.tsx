import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { useLegacyStylesheets } from '@/lib/legacyStyles';

export interface LegalTocItem {
  id: string;
  label: string;
}

interface LegalDocumentLayoutProps {
  title: string;
  lead: string;
  versionLabel: string;
  toc: LegalTocItem[];
  children: ReactNode;
}

const NAV_LINKS = [
  { to: '/regras', label: 'Regras da Comunidade' },
  { to: '/termos', label: 'Termos de Uso' },
  { to: '/privacidade', label: 'Política de Privacidade' },
];

export function LegalContactDisplay({ email }: { email: string | null }) {
  if (!email) {
    return (
      <span className="legal-pending">Canal de contato ainda não configurado pelo operador</span>
    );
  }
  return <a href={`mailto:${email}`}>{email}</a>;
}

export function LegalDocumentLayout({
  title,
  lead,
  versionLabel,
  toc,
  children,
}: LegalDocumentLayoutProps) {
  const { pathname } = useLocation();
  useLegacyStylesheets('legal', `${title} · MetaDuel`);

  return (
    <>
      <header className="legal-top">
        <div className="legal-top-inner">
          <Link className="legal-logo" to="/login">
            <img src="/assets/metaduel-emblem.svg" alt="" /> METADUEL
          </Link>
          <nav className="legal-nav" aria-label="Documentos do MetaDuel">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                aria-current={pathname === item.to ? 'page' : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main className="legal-shell">
        <div className="legal-intro">
          <div className="legal-kicker">METADUEL · TRANSPARÊNCIA E COMUNIDADE</div>
          <h1>{title}</h1>
          <p className="legal-lead">{lead}</p>
          <p className="legal-date">{versionLabel}</p>
        </div>

        <div className="legal-layout">
          <aside className="legal-toc">
            <strong>CONTEÚDO</strong>
            {toc.map((item) => (
              <a key={item.id} href={`#${item.id}`}>
                {item.label}
              </a>
            ))}
          </aside>

          <article className="legal-content">{children}</article>
        </div>
      </main>

      <footer className="legal-bottom">
        MetaDuel · Informações públicas para duelistas. <Link to="/regras">Regras</Link>
        <Link to="/termos">Termos</Link>
        <Link to="/privacidade">Privacidade</Link>
      </footer>
    </>
  );
}
