"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, destinationForMe, type Me } from "../../../lib/auth";

type OperationsForm = {
  hostingProvider: string;
  hostingRegion: string;
  databaseProvider: string;
  databaseRegion: string;
  storageProvider: string;
  storageRegion: string;
  backupProvider: string;
  backupRegion: string;
  emailProvider: string;
  emailRegion: string;
  rpoHours: string;
  rtoHours: string;
  retentionDays: string;
};

type OperationsConfig = {
  id: number;
  updatedAt: string;
  hostingProvider: string | null;
  hostingRegion: string | null;
  databaseProvider: string | null;
  databaseRegion: string | null;
  storageProvider: string | null;
  storageRegion: string | null;
  backupProvider: string | null;
  backupRegion: string | null;
  emailProvider: string | null;
  emailRegion: string | null;
  rpoHours: number | null;
  rtoHours: number | null;
  retentionDays: number | null;
};

const EMPTY_FORM: OperationsForm = {
  hostingProvider: "", hostingRegion: "", databaseProvider: "", databaseRegion: "",
  storageProvider: "", storageRegion: "", backupProvider: "", backupRegion: "",
  emailProvider: "", emailRegion: "", rpoHours: "", rtoHours: "", retentionDays: "",
};

const providerFields: { key: keyof OperationsForm; label: string }[] = [
  { key: "hostingProvider", label: "Hostingleverandør" },
  { key: "hostingRegion", label: "Hostingregion / dataplacering" },
  { key: "databaseProvider", label: "Databasetjeneste" },
  { key: "databaseRegion", label: "Databaseregion / dataplacering" },
  { key: "storageProvider", label: "Objektlagerleverandør" },
  { key: "storageRegion", label: "Objektlagerregion" },
  { key: "backupProvider", label: "Backupleverandør" },
  { key: "backupRegion", label: "Backupregion" },
  { key: "emailProvider", label: "E-mailleverandør" },
  { key: "emailRegion", label: "E-mailregion" },
];

const recoveryFields: { key: keyof OperationsForm; label: string; min: number }[] = [
  { key: "rpoHours", label: "RPO (timer)", min: 0 },
  { key: "rtoHours", label: "RTO (timer)", min: 0 },
  { key: "retentionDays", label: "Retention (dage)", min: 1 },
];

const panel = { border: "1px solid #e2e8e1", borderRadius: 12, background: "#fff", padding: 20 };
const control = {
  width: "100%", boxSizing: "border-box" as const, minHeight: 44,
  border: "1px solid #dfe5dc", borderRadius: 7, padding: "10px 12px",
  font: "inherit", fontSize: 16, background: "#fff", color: "#17231e",
};
const labelStyle = { display: "grid", gap: 6, color: "#34463b", fontSize: 16, fontWeight: 600 as const };
const legendStyle = { color: "#20382c", fontSize: 18, fontWeight: 700, marginBottom: 14, padding: 0 };

function formFromConfig(config: OperationsConfig | null): OperationsForm {
  if (!config) return EMPTY_FORM;
  return {
    hostingProvider: config.hostingProvider ?? "",
    hostingRegion: config.hostingRegion ?? "",
    databaseProvider: config.databaseProvider ?? "",
    databaseRegion: config.databaseRegion ?? "",
    storageProvider: config.storageProvider ?? "",
    storageRegion: config.storageRegion ?? "",
    backupProvider: config.backupProvider ?? "",
    backupRegion: config.backupRegion ?? "",
    emailProvider: config.emailProvider ?? "",
    emailRegion: config.emailRegion ?? "",
    rpoHours: config.rpoHours === null ? "" : String(config.rpoHours),
    rtoHours: config.rtoHours === null ? "" : String(config.rtoHours),
    retentionDays: config.retentionDays === null ? "" : String(config.retentionDays),
  };
}

function nullableText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function nullableNumber(value: string): number | null {
  return value.trim() ? Number(value) : null;
}

export default function AdminOperationsSettingsPage() {
  const router = useRouter();
  const [form, setForm] = useState<OperationsForm>(EMPTY_FORM);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const result = await apiFetch<{ config: OperationsConfig | null }>("/admin/operations-settings");
    setForm(formFromConfig(result.config));
    setUpdatedAt(result.config?.updatedAt ?? null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Me>("/me").then((me) => {
      if (cancelled) return;
      if (me.user.role !== "PIL_ADMIN") { router.replace(destinationForMe(me)); return; }
      void load().catch(() => { if (!cancelled) setError("Driftsindstillingerne kunne ikke hentes."); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }).catch(() => { if (!cancelled) router.replace("/login"); });
    return () => { cancelled = true; };
  }, [router, load]);

  function update(key: keyof OperationsForm, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await apiFetch<{ config: OperationsConfig }>("/admin/operations-settings", {
        method: "PUT",
        body: JSON.stringify({
          hostingProvider: nullableText(form.hostingProvider),
          hostingRegion: nullableText(form.hostingRegion),
          databaseProvider: nullableText(form.databaseProvider),
          databaseRegion: nullableText(form.databaseRegion),
          storageProvider: nullableText(form.storageProvider),
          storageRegion: nullableText(form.storageRegion),
          backupProvider: nullableText(form.backupProvider),
          backupRegion: nullableText(form.backupRegion),
          emailProvider: nullableText(form.emailProvider),
          emailRegion: nullableText(form.emailRegion),
          rpoHours: nullableNumber(form.rpoHours),
          rtoHours: nullableNumber(form.rtoHours),
          retentionDays: nullableNumber(form.retentionDays),
        }),
      });
      setForm(formFromConfig(result.config));
      setUpdatedAt(result.config.updatedAt);
      setNotice("Driftsindstillingerne er gemt.");
    } catch {
      setError("Driftsindstillingerne kunne ikke gemmes. Kontrollér felterne, og prøv igen.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="main-area"><p>Henter driftsindstillinger…</p></div>;

  const hasValues = Object.values(form).some((value) => value.trim() !== "");
  const renderField = (field: { key: keyof OperationsForm; label: string; min?: number }) => (
    <label key={field.key} style={labelStyle}>
      {field.label}
      <input
        style={control}
        type={field.min === undefined ? "text" : "number"}
        min={field.min}
        maxLength={field.min === undefined ? 200 : undefined}
        value={form[field.key]}
        onChange={(event) => update(field.key, event.target.value)}
        autoComplete="off"
      />
    </label>
  );

  return (
    <div className="main-area" style={{ maxWidth: 1100 }}>
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Driftsindstillinger</h1>
          <p className="page-sub">Udfyld leverandører, dataplacering og genopretningsmål via formularen.</p>
        </div>
        <a className="text-link" href="/admin">Tilbage til PIL-admin</a>
      </header>

      <section style={{ ...panel, marginBottom: 16 }}>
        <div className="panel-head">
          <div>
            <h2 className="panel-title" style={{ fontSize: 20 }}>Drifts- og leverandørvalg</h2>
            <p className="panel-hint" style={{ fontSize: 16 }}>Felterne starter tomme og gemmes i databasen. Der er ingen forudvalgte leverandører eller standardtal.</p>
          </div>
          <span className="mini-tag">{hasValues ? "Udfyldt" : "Ikke konfigureret"}</span>
        </div>
        <form onSubmit={save}>
          <fieldset style={{ border: 0, padding: 0, margin: "0 0 22px" }}>
            <legend style={legendStyle}>Leverandører og dataplacering</legend>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
              {providerFields.map(renderField)}
            </div>
          </fieldset>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={legendStyle}>Genopretning og retention</legend>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14 }}>
              {recoveryFields.map(renderField)}
            </div>
          </fieldset>
          {error && <p role="alert" style={{ padding: 12, borderRadius: 7, background: "#f8e9e4", color: "#8d3e2d", fontSize: 16 }}>{error}</p>}
          {notice && <p role="status" style={{ color: "#315f4c", fontSize: 16 }}>{notice}</p>}
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12, marginTop: 20 }}>
            <p style={{ margin: 0, color: "#34463b", fontSize: 16 }}>
              {updatedAt ? `Sidst gemt ${new Date(updatedAt).toLocaleString("da-DK")}.` : "Der er endnu ikke gemt driftsindstillinger."}
            </p>
            <button type="submit" disabled={saving} style={{ minHeight: 44, border: 0, borderRadius: 7, padding: "10px 16px", background: "#315f4c", color: "#fff", fontWeight: 700, fontSize: 16, cursor: saving ? "not-allowed" : "pointer" }}>
              {saving ? "Gemmer…" : "Gem driftsindstillinger"}
            </button>
          </div>
        </form>
      </section>

      <p style={{ color: "#34463b", fontSize: 16 }}>
        Formularen gemmer kun ikke-følsomme driftsmetadata. Den ændrer ikke miljøvariabler, aktiverer ikke en leverandør og er ikke en juridisk eller driftsmæssig godkendelse. Indtast ikke passwords, API-nøgler eller personoplysninger.
      </p>
    </div>
  );
}
