import PortalShell from "../../components/portal-shell";

export default function OrganizationAdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <PortalShell
      sectionLabel="ORGANISATION"
      userLabel="Organisationsadministrator"
      onboardingRole="organization-admin"
      navigation={[
        { href: "/organization-admin", label: "Overblik", icon: "⌂", active: true },
      ]}
    >
      {children}
    </PortalShell>
  );
}
