import PortalShell from "../../components/portal-shell";

export default function OrganizationAdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <PortalShell
      sectionLabel="ORGANISATION"
      userLabel="Organisationsadministrator"
      navigation={[
        { href: "/organization-admin", label: "Overblik", icon: "⌂", active: true },
      ]}
    >
      {children}
    </PortalShell>
  );
}
