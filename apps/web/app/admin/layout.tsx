import PortalShell from "../../components/portal-shell";

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <PortalShell
      sectionLabel="PIL ADMINISTRATION"
      userLabel="Global platformadministration · Kun for PIL-administratorer"
      navigation={[
        { href: "/admin/mail", label: "E-mail", icon: "✉", active: true },
        { href: "/admin/operations", label: "Driftsstatus", icon: "◷", active: false },
      ]}
    >
      {children}
    </PortalShell>
  );
}
