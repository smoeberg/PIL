"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, destinationForMe, type Me } from "../../../lib/auth";

type ProfileForm = {
  displayName: string;
  legalName: string;
  cvrNumber: string;
  addressLine1: string;
  postalCode: string;
  city: string;
  region: string;
  country: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  website: string;
};

type PlatformProfile = ProfileForm & { id: number; updatedAt: string };
const EMPTY_FORM: ProfileForm = {
  displayName: "", legalName: "", cvrNumber: "", addressLine1: "", postalCode: "",
  city: "", region: "", country: "", contactName: "", contactEmail: "", contactPhone: "", website: "",
};

const panel = { border: "1px solid #e2e8e1", borderRadius: 12, background: "#fff", padding: 20 };
const control = { width: "100%", boxSizing: "border-box" as const, border: "1px solid #dfe5dc", borderRadius: 7, padding: "10px 12px", font: "inherit", background: "#fff", color: "#17231e" };
const labelStyle = { display: "grid", gap: 6, color: "#647268", fontSize: 12, fontWeight: 650 as const };

export default function AdminPlatformProfilePage() {
  const router = useRouter();
  const [form, setForm] = useState<ProfileForm>(EMPTY_FORM);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const result = await apiFetch<{ profile: PlatformProfile | null }>("/admin/platform-profile");
    const profile = result.profile;
    setForm(profile ? {
      displayName: profile.displayName ?? "",
      legalName: profile.legalName ?? "",
      cvrNumber: profile.cvrNumber ?? "",
      addressLine1: profile.addressLine1 ?? "",
      postalCode: profile.postalCode ?? "",
      city: profile.city ?? "",
      region: profile.region ?? "",
      country: profile.country ?? "",
      contactName: profile.contactName ?? "",
      contactEmail: profile.contactEmail ?? "",
      contactPhone: profile.contactPhone ?? "",
      website: profile.website ?? "",
    } : EMPTY_FORM);
    setUpdatedAt(profile?.updatedAt ?? null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Me>("/me").then((me) => {
      if (cancelled) return;
      if (me.user.role !== "PIL_ADMIN") { router.replace(destinationForMe(me)); return; }
      void load().catch(() => { if (!cancelled) setError("Virksomhedsprofilen kunne ikke hentes."); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }).catch(() => { if (!cancelled) router.replace("/login"); });
    return () => { cancelled = true; };
  }, [router, load]);

  function update<K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await apiFetch<{ profile: PlatformProfile }>("/admin/platform-profile", {
        method: "PUT",
        body: JSON.stringify(form),
      });
      setUpdatedAt(result.profile.updatedAt);
      setNotice("Virksomhedsprofilen er gemt.");
    } catch {
      setError("Virksomhedsprofilen kunne ikke gemmes. Kontrollér oplysningerne, og prøv igen.");
    } finally {
      setSaving(false);
    }
  }

  const fields: { key: keyof ProfileForm; label: string; type?: string; maxLength: number }[] = [
    { key: "displayName", label: "Virksomhedsnavn / navn udadtil", maxLength: 200 },
    { key: "legalName", label: "Juridisk navn (hvis andet)", maxLength: 200 },
    { key: "cvrNumber", label: "CVR-nummer", maxLength: 32 },
    { key: "addressLine1", label: "Adresse", maxLength: 200 },
    { key: "postalCode", label: "Postnummer", maxLength: 32 },
    { key: "city", label: "By", maxLength: 100 },
    { key: "region", label: "Region", maxLength: 100 },
    { key: "country", label: "Land", maxLength: 100 },
    { key: "contactName", label: "Kontaktperson", maxLength: 200 },
    { key: "contactEmail", label: "Kontakt-e-mail", type: "email", maxLength: 254 },
    { key: "contactPhone", label: "Telefon", type: "tel", maxLength: 64 },
    { key: "website", label: "Hjemmeside", type: "url", maxLength: 500 },
  ];

  if (loading) return <main className="main-area"><p>Henter virksomhedsprofil…</p></main>;

  const hasIdentity = Boolean(form.displayName.trim() || form.legalName.trim());

  return (
    <main className="main-area" style={{ maxWidth: 960 }}>
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Virksomhedsprofil</h1>
          <p className="page-sub">Oplysninger om den juridiske og kommercielle enhed bag platformen.</p>
        </div>
        <a className="text-link" href="/admin">Tilbage til PIL-admin</a>
      </header>

      <section style={{ ...panel, marginBottom: 16 }}>
        <div className="panel-head">
          <div>
            <h2 className="panel-title">Registrerede oplysninger</h2>
            <p className="panel-hint">Oplysningerne gemmes i databasen. Ingen virksomhedsnavne, CVR-numre, adresser eller kontaktoplysninger er forudfyldt.</p>
          </div>
          <span className="mini-tag">{hasIdentity ? "Oplysninger indtastet" : "Ikke konfigureret"}</span>
        </div>
        <form onSubmit={save}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
            {fields.map((field) => (
              <label key={field.key} style={labelStyle}>
                {field.label}
                <input
                  style={control}
                  type={field.type ?? "text"}
                  maxLength={field.maxLength}
                  value={form[field.key]}
                  onChange={(event) => update(field.key, event.target.value)}
                  autoComplete="off"
                />
              </label>
            ))}
          </div>
          {error && <p role="alert" style={{ padding: 12, borderRadius: 7, background: "#f8e9e4", color: "#8d3e2d" }}>{error}</p>}
          {notice && <p role="status" style={{ color: "#315f4c" }}>{notice}</p>}
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12, marginTop: 20 }}>
            <p style={{ margin: 0, color: "#718075", fontSize: 12 }}>
              {updatedAt ? `Sidst gemt ${new Date(updatedAt).toLocaleString("da-DK")}.` : "Der er endnu ikke gemt en virksomhedsprofil."}
            </p>
            <button type="submit" disabled={saving} style={{ border: 0, borderRadius: 7, padding: "10px 16px", background: "#315f4c", color: "#fff", fontWeight: 650, cursor: saving ? "not-allowed" : "pointer" }}>
              {saving ? "Gemmer…" : "Gem virksomhedsoplysninger"}
            </button>
          </div>
        </form>
      </section>

      <p style={{ color: "#718075", fontSize: 12 }}>
        Profilen er konfiguration og fastslår ikke i sig selv, hvem der er dataansvarlig, databehandler eller kontraktpart. Disse juridiske roller skal afklares og godkendes særskilt.
      </p>
    </main>
  );
}
