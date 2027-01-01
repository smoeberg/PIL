import Link from "next/link";
import type { ReactNode } from "react";
import NotificationCenter from "./notification-center";
import OnboardingChecklist, { type OnboardingRole } from "./onboarding-checklist";

export type PortalNavigationItem = {
  href: string;
  label: string;
  icon: string;
  active?: boolean;
};

type PortalShellProps = {
  sectionLabel: string;
  userLabel?: string | null;
  navigation: PortalNavigationItem[];
  onboardingRole?: OnboardingRole;
  showAccountLink?: boolean;
  children: ReactNode;
};

export default function PortalShell({
  sectionLabel,
  userLabel,
  navigation,
  onboardingRole,
  showAccountLink = true,
  children,
}: PortalShellProps) {
  return (
    <div className="app-shell">
      <a className="portal-skip-link" href="#portal-main">Gå til hovedindhold</a>
      <aside className="sidebar">
        <Link className="side-brand" href="/" aria-label="PIL – forsiden">
          pil<span>.</span>
        </Link>
        <div className="side-label">{sectionLabel}</div>
        <nav className="side-nav" aria-label={sectionLabel}>
          {navigation.map((item) => (
            <Link
              key={item.href}
              className={item.active ? "active" : undefined}
              href={item.href}
              aria-label={item.label}
              aria-current={item.active ? "page" : undefined}
            >
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              <span className="nav-text">{item.label}</span>
            </Link>
          ))}
          {showAccountLink && <Link href="/account" aria-label="Konto og profil">
            <span className="nav-icon" aria-hidden="true">◎</span>
            <span className="nav-text">Konto og profil</span>
          </Link>}
        </nav>
        <div className="side-notifications"><NotificationCenter /></div>
        <div className="side-bottom">
          {userLabel || "PIL"}
        </div>
      </aside>
      <main id="portal-main" className="portal-content" tabIndex={-1}>
        {onboardingRole && <div className="portal-onboarding"><OnboardingChecklist role={onboardingRole} /></div>}
        {children}
      </main>
    </div>
  );
}
