"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, destinationForMe, type Me } from "../../../lib/auth";

type MailConfig = {
  host: string; port: number; secure: boolean; username: string | null;
  passwordConfigured: boolean; fromEmail: string;
  enabled: boolean; updatedAt?: string;
};
type EmailTemplate = {
  id: string; key: "magic_link" | "invitation"; locale: string;
  subject: string; textBody: string; htmlBody: string | null;
  version: number; updatedAt: string;
};
type EmailTemplateRevision = { id: string; version: number; subject: string; textBody: string; htmlBody: string | null; createdAt: string };
type MailAdminResponse = { config: MailConfig | null; templates: EmailTemplate[] };


export default function AdminMailPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [config, setConfig] = useState<MailConfig | null>(null);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [revisions, setRevisions] = useState<EmailTemplateRevision[]>([]);
  const [host, setHost] = useState("");
  const [port, setPort] = useState("587");
  const [secure, setSecure] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [selectedKey, setSelectedKey] = useState<"magic_link" | "invitation">("magic_link");
  const [subject, setSubject] = useState("");
  const [textBody, setTextBody] = useState("");
  const [htmlBody, setHtmlBody] = useState("");

  const selectedTemplate = useMemo(
    () => templates.find((item) => item.key === selectedKey && item.locale === "da-DK"),
    [templates, selectedKey],
  );
  const previewText = useMemo(() => {
    const values: Record<string, string> = selectedKey === "magic_link"
      ? { link: "https://pil.example/login?preview=1" }
      : { teacherName: "Testunderviser", loginUrl: "https://pil.example/login" };
    Object.assign(values, {
      companyDisplayName: "Testværdi",
      companyLegalName: "Testværdi",
      companyCvrNumber: "Ikke konfigureret",
      companyAddressLine1: "Ikke konfigureret",
      companyPostalCode: "Ikke konfigureret",
      companyCity: "Ikke konfigureret",
      companyRegion: "Ikke konfigureret",
      companyCountry: "Ikke konfigureret",
      companyContactName: "Ikke konfigureret",
      companyContactEmail: "Ikke konfigureret",
      companyContactPhone: "Ikke konfigureret",
      companyWebsite: "Ikke konfigureret",
    });
    return textBody.replace(/{{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*}}/g, (_match, key: string) => values[key] ?? `{{${key}}}`);
  }, [textBody, selectedKey]);

  const load = useCallback(async () => {
    const data = await apiFetch<MailAdminResponse>("/admin/mail");
    setConfig(data.config);
    setTemplates(data.templates);
    if (data.config) {
      setHost(data.config.host); setPort(String(data.config.port)); setSecure(data.config.secure);
      setUsername(data.config.username ?? ""); setFromEmail(data.config.fromEmail);
      setEnabled(data.config.enabled);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Me>("/me").then(async (me) => {
      if (cancelled) return;
      if (me.user.role !== "PIL_ADMIN") { router.replace(destinationForMe(me)); return; }
      try { await load(); }
      catch { if (!cancelled) { setLoadFailed(true); setError("Kunne ikke hente mailindstillingerne."); } }
      finally { if (!cancelled) setLoading(false); }
    }).catch(() => { if (!cancelled) router.replace("/login"); });
    return () => { cancelled = true; };
  }, [router, load]);

  useEffect(() => {
    if (!selectedTemplate) return;
    setSubject(selectedTemplate.subject);
    setTextBody(selectedTemplate.textBody);
    setHtmlBody(selectedTemplate.htmlBody ?? "");
  }, [selectedTemplate]);

  useEffect(() => {
    if (loading) return;
    apiFetch<{ revisions: EmailTemplateRevision[] }>(`/admin/mail/templates/${selectedKey}/revisions`)
      .then((result) => setRevisions(result.revisions))
      .catch(() => setRevisions([]));
  }, [selectedKey, loading]);

  async function saveConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice("");
    try {
      const saved = await apiFetch<MailConfig>("/admin/mail/config", {
        method: "PUT",
        body: JSON.stringify({
          host, port: Number(port), secure, username: username || null,
          ...(password ? { password } : {}),
          fromEmail, enabled,
        }),
      });
      setConfig(saved); setPassword("");
      setNotice("Mailserverindstillingerne er gemt.");
    } catch { setError("Kunne ikke gemme indstillingerne. Kontrollér felterne og krypteringsnøglen på serveren."); }
  }

  async function runAction(path: string, success: string) {
    setError(""); setNotice("");
    try {
      await apiFetch(path, { method: "POST" });
      setNotice(success);
    } catch { setError("Handlingen kunne ikke gennemføres. Kontrollér mailserverens indstillinger."); }
  }

  async function saveTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice("");
    try {
      const saved = await apiFetch<EmailTemplate>(`/admin/mail/templates/${selectedKey}`, {
        method: "PUT",
        body: JSON.stringify({ locale: "da-DK", subject, textBody, htmlBody: htmlBody || null }),
      });
      setTemplates((current) => [...current.filter((item) => !(item.key === saved.key && item.locale === saved.locale)), saved]);
      setNotice(`Mailskabelonen er gemt som version ${saved.version}.`);
    } catch { setError("Mailskabelonen kunne ikke gemmes."); }
  }

  if (loading) return <div className="main-area"><p>Henter administration…</p></div>;

  return (
    <div className="main-area admin-ui-page-mail">
      <header className="page-head">
        <div><p className="eyebrow">PIL PLATFORM</p><h1>Mailadministration</h1><p className="page-sub">Global mailserver og systemets mailskabeloner.</p></div>
        <a className="text-link" href="/admin">Tilbage til PIL-admin</a>
      </header>

      {error && <p role="alert" className="admin-ui-alert admin-ui-alert-error">{error}</p>}
      {notice && <p role="status" className="admin-ui-alert admin-ui-alert-success">{notice}</p>}

      {!loadFailed && <>
      <section className="panel">
        <div className="panel-head"><div><h2 className="panel-title">Mailserver</h2><p className="panel-hint">SMTP-indstillinger gælder for hele PIL-platformen.</p></div>
          <span className="demo-note">{config?.enabled ? "AKTIVERET" : "DEAKTIVERET"}</span>
        </div>
        <form onSubmit={saveConfig} className="admin-ui-stack admin-ui-gap-15">
          <div className="admin-ui-grid admin-ui-grid-mail">
            <label className="admin-ui-label">SMTP-vært<input className="admin-ui-field" value={host} onChange={(e) => setHost(e.target.value)} required placeholder="smtp.example.com" /></label>
            <label className="admin-ui-label">Port<input className="admin-ui-field" type="number" min="1" max="65535" value={port} onChange={(e) => setPort(e.target.value)} required /></label>
            <label className="admin-ui-label">TLS / SSL<select className="admin-ui-field" value={secure ? "secure" : "starttls"} onChange={(e) => setSecure(e.target.value === "secure")}><option value="starttls">STARTTLS</option><option value="secure">Implicit TLS</option></select></label>
          </div>
          <div className="admin-ui-grid admin-ui-grid-two">
            <label className="admin-ui-label">SMTP-brugernavn<input className="admin-ui-field" value={username} onChange={(e) => setUsername(e.target.value)} /></label>
            <label className="admin-ui-label">SMTP-adgangskode<input className="admin-ui-field" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={config?.passwordConfigured ? "Adgangskode gemt – udfyld kun ved ændring" : "Adgangskode"} /></label>
          </div>
          <div className="admin-ui-grid admin-ui-grid-two">
            <label className="admin-ui-label">Teknisk afsenderadresse<input className="admin-ui-field" type="email" value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} required placeholder="no-reply@example.com" /></label>
            <p className="panel-hint">Afsendernavnet hentes fra virksomhedsprofilen. Udfyld visningsnavn eller juridisk navn under <a href="/admin/platform-profile" className="text-link">Administration → Virksomhedsprofil</a>.</p>
          </div>
          <label className="admin-ui-row admin-ui-gap-9 admin-ui-text admin-ui-small"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Aktivér mailafsendelse fra PIL</label>
          <div className="admin-ui-row admin-ui-gap-9">
            <button className="admin-ui-button" type="submit">Gem mailserver</button>
            <button className="admin-ui-button admin-ui-button-secondary" type="button" onClick={() => runAction("/admin/mail/verify", "Forbindelsen til mailserveren er verificeret.")}>Test forbindelse</button>
            <button className="admin-ui-button admin-ui-button-secondary" type="button" onClick={() => runAction("/admin/mail/test", "Mailserveren har accepteret testmailen til din administratoradresse.")}>Send testmail til mig</button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head"><div><h2 className="panel-title">Mailskabeloner</h2><p className="panel-hint">Redigér standardmails. Variabler erstattes automatisk ved afsendelse.</p></div></div>
        <div className="admin-ui-row admin-ui-gap-8 admin-ui-mb-16">
          <button type="button" className={selectedKey === "magic_link" ? "admin-ui-button admin-ui-button-selected" : "admin-ui-button admin-ui-button-secondary"} onClick={() => setSelectedKey("magic_link")}>Login-link</button>
          <button type="button" className={selectedKey === "invitation" ? "admin-ui-button admin-ui-button-selected" : "admin-ui-button admin-ui-button-secondary"} onClick={() => setSelectedKey("invitation")}>Elevinvitation</button>
        </div>
        <form onSubmit={saveTemplate} className="admin-ui-stack admin-ui-gap-13">
          <p className="panel-hint">Variabler: <code>{"{{link}}"}</code>, <code>{"{{teacherName}}"}</code>, <code>{"{{loginUrl}}"}</code> og virksomhedsprofilens felter: <code>{"{{companyDisplayName}}"}</code>, <code>{"{{companyLegalName}}"}</code>, <code>{"{{companyCvrNumber}}"}</code>, <code>{"{{companyAddressLine1}}"}</code>, <code>{"{{companyPostalCode}}"}</code>, <code>{"{{companyCity}}"}</code>, <code>{"{{companyRegion}}"}</code>, <code>{"{{companyCountry}}"}</code>, <code>{"{{companyContactName}}"}</code>, <code>{"{{companyContactEmail}}"}</code>, <code>{"{{companyContactPhone}}"}</code> og <code>{"{{companyWebsite}}"}</code>. Manglende profilfelter vises som “Ikke konfigureret”. Sprog: dansk.</p>
          <label className="admin-ui-label">Emne<input className="admin-ui-field" value={subject} onChange={(e) => setSubject(e.target.value)} required /></label>
          <label className="admin-ui-label">Tekstversion<textarea className="admin-ui-field admin-ui-textarea-lg" value={textBody} onChange={(e) => setTextBody(e.target.value)} required /></label>
          <label className="admin-ui-label">HTML-version (valgfri)<textarea className="admin-ui-field admin-ui-textarea-md" value={htmlBody} onChange={(e) => setHtmlBody(e.target.value)} placeholder="<p>Hej ...</p>" /></label>
          <div className="admin-ui-row">
            <button className="admin-ui-button" type="submit">Gem ny version</button>
            <button type="button" className="admin-ui-button admin-ui-button-secondary" onClick={() => runAction(`/admin/mail/templates/${selectedKey}/test`, "Mailserveren har accepteret testskabelonen til din administratoradresse.")}>Send test af aktiv skabelon</button>
            <span className="panel-hint">{selectedTemplate ? `Aktuel version: ${selectedTemplate.version}` : "Standardindhold"}</span>
          </div>
        </form>
        <div className="admin-ui-preview">
          <p className="eyebrow">FORHÅNDSVISNING · TESTDATA</p>
          <strong className="admin-ui-block admin-ui-mb-12">{subject}</strong>
          <pre className="admin-ui-prewrap admin-ui-m-0">{previewText}</pre>
        </div>
        <div className="admin-ui-mt-20">
          <h3 className="panel-title">Tidligere versioner</h3>
          {revisions.length === 0 ? <p className="panel-hint">Der er endnu ingen tidligere versioner.</p> : (
            <div className="admin-ui-stack admin-ui-gap-7">
              {revisions.map((revision) => (
                <div key={revision.id} className="admin-ui-revision">
                  <span className="admin-ui-small">Version {revision.version} · {new Date(revision.createdAt).toLocaleString("da-DK")} · {revision.subject}</span>
                  <button type="button" className="text-link" onClick={() => { setSubject(revision.subject); setTextBody(revision.textBody); setHtmlBody(revision.htmlBody ?? ""); }}>Indlæs i editor</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
      </>}
      <p className="panel-hint admin-ui-mt-16">Adgang til denne side og dens API er begrænset til rollen PIL_ADMIN. Ændringer registreres i auditloggen.</p>
    </div>
  );
}
