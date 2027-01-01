"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, destinationForMe, type Me } from "../../../lib/auth";

type StorageSnapshot = {
  generatedAt: string;
  storage: {
    assets: number;
    uploadedAssets: number;
    studentRecordings: number;
    referenceAssets: number;
    privateAssets: number;
    sharedAssets: number;
    missingStorageKeys: number;
    retentionExpiringSoon: number;
    pendingDeletions: number;
    processingDeletions: number;
    failedDeletions: number;
  };
  backup: {
    storageMode: "local" | "s3";
    configurationStatus: "ready" | "incomplete";
    restoreAcceptance: "requires-installation-specific-verification";
  };
};

const metrics: [keyof StorageSnapshot["storage"], string][] = [
  ["assets", "Lydassets"],
  ["uploadedAssets", "Uploadede"],
  ["studentRecordings", "Elevoptagelser"],
  ["referenceAssets", "Referencelyd"],
  ["privateAssets", "Private"],
  ["sharedAssets", "Delt"],
  ["missingStorageKeys", "Mangler fillager-nøgle"],
  ["retentionExpiringSoon", "Udløber inden 30 dage"],
  ["pendingDeletions", "Planlagte sletninger"],
  ["processingDeletions", "Behandlede sletninger"],
  ["failedDeletions", "Fejlede sletninger"],
];

export default function AdminStoragePage() {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<StorageSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      setSnapshot(await apiFetch<StorageSnapshot>("/admin/storage"));
    } catch {
      setError("Fillagerstatus kunne ikke hentes. Kontrollér API-forbindelsen.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Me>("/me").then((me) => {
      if (cancelled) return;
      if (me.user.role !== "PIL_ADMIN") {
        router.replace(destinationForMe(me));
        return;
      }
      void load().finally(() => { if (!cancelled) setLoading(false); });
    }).catch(() => {
      if (!cancelled) router.replace("/login");
    });
    return () => { cancelled = true; };
  }, [router, load]);

  if (loading) return <div className="main-area"><p>Henter fillagerstatus…</p></div>;

  return (
    <div className="main-area admin-storage-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Fillager og backup</h1>
          <p className="page-sub">Aggregeret lagerstatus, retention og restore-vejledning.</p>
        </div>
        <div className="head-actions">
          <Link className="text-link" href="/admin">Tilbage til PIL-admin</Link>
          <button type="button" onClick={() => void load()}>Opdatér status</button>
        </div>
      </header>
      {error && <p className="admin-storage-error" role="alert">{error}</p>}
      {snapshot && <>
        <p className="admin-storage-updated">Senest opdateret {new Date(snapshot.generatedAt).toLocaleString("da-DK")}</p>
        <section className="panel" aria-labelledby="storage-metrics-heading">
          <div className="panel-head">
            <div><h2 className="panel-title" id="storage-metrics-heading">Lagerstatus</h2><p className="panel-hint">Kun aggregerede antal. Der vises ingen filnøgler, checksum eller elevidentitet.</p></div>
          </div>
          <div className="admin-storage-metrics">
            {metrics.map(([key, label]) => <div key={key}><span>{label}</span><strong>{snapshot.storage[key]}</strong></div>)}
          </div>
        </section>
        <section className="panel" aria-labelledby="backup-heading">
          <div className="panel-head">
            <div><h2 className="panel-title" id="backup-heading">Backup og restore</h2><p className="panel-hint">Storage-mode: {snapshot.backup.storageMode === "s3" ? "S3-objektlager" : "lokal fillager"}. {snapshot.backup.configurationStatus === "incomplete" ? "S3-konfigurationen er ufuldstændig." : ""}</p></div>
          </div>
          <p>Backup- og restoreprocedurer findes i driftsdokumentationen. En faktisk restore-øvelse skal udføres og dokumenteres af driftsansvarlig på en isoleret destination.</p>
          <p>Denne side starter hverken backup eller restore. Restore kan overskrive destinationens database og filer og må kun bruges efter udtrykkelig godkendelse.</p>
          <Link className="text-link" href="/admin/retention">Se retention og sletningsjob ↗</Link>
        </section>
      </>}
      <p className="admin-storage-note">Kapacitet og faktisk backupfriskhed kan ikke måles af dette API-kald. Følg driftsmonitoreringen og restore-øvelsen separat.</p>
    </div>
  );
}
