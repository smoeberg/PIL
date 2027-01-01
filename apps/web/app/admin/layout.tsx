"use client";

import { usePathname } from "next/navigation";
import PortalShell from "../../components/portal-shell";

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  return (
    <PortalShell
      sectionLabel="PIL ADMINISTRATION"
      userLabel="Global platformadministration · Kun for PIL-administratorer"
      onboardingRole="pil-admin"
      navigation={[
        { href: "/admin", label: "Overblik", icon: "⌂", active: pathname === "/admin" },
        { href: "/admin/users", label: "Brugere", icon: "♙", active: pathname.startsWith("/admin/users") },
        { href: "/admin/child-picture-login", label: "Billedlogin", icon: "▦", active: pathname.startsWith("/admin/child-picture-login") },
        { href: "/admin/platform-profile", label: "Virksomhedsprofil", icon: "▣", active: pathname.startsWith("/admin/platform-profile") },
        { href: "/admin/organizations", label: "Organisationer", icon: "▦", active: pathname.startsWith("/admin/organizations") },
        { href: "/admin/mail", label: "E-mail", icon: "✉", active: pathname.startsWith("/admin/mail") },
        { href: "/admin/operations", label: "Driftsstatus", icon: "◷", active: pathname.startsWith("/admin/operations") && !pathname.startsWith("/admin/operations-settings") },
        { href: "/admin/operations-settings", label: "Driftsindstillinger", icon: "⚙", active: pathname.startsWith("/admin/operations-settings") },
        { href: "/admin/retention", label: "Retention", icon: "⌫", active: pathname.startsWith("/admin/retention") },
        { href: "/admin/storage", label: "Fillager", icon: "▤", active: pathname.startsWith("/admin/storage") },
        { href: "/admin/audit", label: "Auditlog", icon: "▤", active: pathname.startsWith("/admin/audit") },
      ]}
    >
      {children}
    </PortalShell>
  );
}
