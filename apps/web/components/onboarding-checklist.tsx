import Link from "next/link";

export type OnboardingRole = "student" | "teacher" | "organization-admin" | "pil-admin";

type OnboardingStep = {
  title: string;
  description: string;
  href: string;
  label: string;
};

const stepsByRole: Record<OnboardingRole, OnboardingStep[]> = {
  student: [
    { title: "Find din næste lektie", description: "Din lærer samler øveopgaverne ét sted.", href: "#mine-lektier", label: "Se mine lektier" },
    { title: "Start et lille øvepas", description: "Vælg en lektie og følg trinene i dit eget tempo.", href: "#ovecoach", label: "Øv nu" },
    { title: "Bestem deling selv", description: "Du vælger, om din lærer må se din refleksion.", href: "#mere", label: "Mine refleksioner under Mere" },
    { title: "Gør kontoen klar", description: "En voksen kan aktivere billedlogin for dig.", href: "#mere", label: "Konto og billedlogin under Mere" },
  ],
  teacher: [
    { title: "Invitér din første elev", description: "Eleven accepterer invitationen fra sin egen konto.", href: "#elever", label: "Mine elever" },
    { title: "Planlæg undervisningen", description: "Opret tider og knyt lektier til den rigtige relation.", href: "#kalender", label: "Kalender" },
    { title: "Følg elevens arbejde", description: "Elevprofilen samler lektier, øvning og feedback.", href: "#elever", label: "Åbn elevprofil" },
    { title: "Hold kontakten", description: "Brug beskeder eller del feedback direkte.", href: "#beskeder", label: "Beskeder" },
  ],
  "organization-admin": [
    { title: "Invitér medlemmer", description: "Invitationen giver kun adgang i din organisation.", href: "/organization-admin", label: "Organisationsoversigt" },
    { title: "Kontrollér roller", description: "Roller og medlemskaber kan ændres med auditspor.", href: "/organization-admin", label: "Medlemmer og roller" },
    { title: "Følg administrative hændelser", description: "Audit viser ændringer uden private elevoplysninger.", href: "/organization-admin", label: "Administrative hændelser" },
    { title: "Opdatér kontaktoplysninger", description: "Hold organisationens kontaktperson og e-mail ajour.", href: "/organization-admin", label: "Organisationsprofil" },
  ],
  "pil-admin": [
    { title: "Administrér brugere", description: "Søg konti og administrér status og globale roller.", href: "/admin/users", label: "Brugeradministration" },
    { title: "Følg platformens drift", description: "Se køer, workerstatus og fejlede job.", href: "/admin/operations", label: "Driftsstatus" },
    { title: "Gennemgå audit", description: "Administrative handlinger er sporbare.", href: "/admin/audit", label: "Auditlog" },
    { title: "Vedligehold virksomhedsprofilen", description: "Ingen virksomhedsoplysninger er forudfyldt.", href: "/admin/platform-profile", label: "Virksomhedsprofil" },
  ],
};

export default function OnboardingChecklist({ role }: { role: OnboardingRole }) {
  const steps = stepsByRole[role];
  const titleId = `onboarding-${role}`;
  return (
    <details className="onboarding-checklist" open>
      <summary>Kom godt i gang</summary>
      <div className="onboarding-checklist-body">
        <p id={titleId}>De første trin i dit arbejdsområde. Du kan folde listen sammen igen.</p>
        <ol aria-labelledby={titleId}>
          {steps.map((step) => (
            <li key={step.title}>
              <strong>{step.title}</strong>
              <span>{step.description}</span>
              <Link href={step.href}>{step.label} ↗</Link>
            </li>
          ))}
        </ol>
      </div>
    </details>
  );
}
