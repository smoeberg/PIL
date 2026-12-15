import { Suspense } from "react";
import AcceptOrganizationInvitationPage from "../accept-page";

export default function Page() {
  return <Suspense fallback={<main className="main-area"><p>Indlæser invitation…</p></main>}><AcceptOrganizationInvitationPage /></Suspense>;
}
