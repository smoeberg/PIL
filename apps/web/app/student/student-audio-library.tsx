import { useMemo, useState } from "react";
import type { AnalysisJobStatus, AudioAsset } from "../../lib/auth";
import { formatRecordedSeconds } from "../media-recorder";

type SharingScope = AudioAsset["sharingScope"];
type SortMode = "newest" | "oldest" | "duration";

type Props = {
  assets: AudioAsset[];
  currentUserId: string;
  analysisJobs: AnalysisJobStatus[] | null;
  analysisJobsError: boolean;
  playingId: string | null;
  canShare: boolean;
  onPlay: (asset: AudioAsset) => void;
  onStartAnalysis: (asset: AudioAsset) => void;
  onUpdateSharing: (asset: AudioAsset, scope: SharingScope) => Promise<AudioAsset>;
  onDelete: (asset: AudioAsset) => Promise<void>;
};

const sharingLabels: Record<SharingScope, string> = {
  PRIVATE: "Kun mig",
  TEACHER: "Delt med lærer",
  ASSIGNMENT: "Delt på lektien",
};

const analysisStatusLabels: Record<AnalysisJobStatus["status"], string> = {
  PENDING: "I kø til gennemgang",
  RUNNING: "Gennemgang i gang",
  COMPLETED: "Gennemgang færdig",
  FAILED: "Gennemgang fejlede",
};

const analysisPhaseLabels: Record<AnalysisJobStatus["phase"], string> = {
  QUEUED: "I kø",
  RUNNING: "Starter",
  TRANSCRIBING: "Lytter til optagelsen",
  ALIGNING: "Sammenligner med noderne",
  ANALYZING: "Gennemgår optagelsen",
  RETRYING: "Prøver igen",
  ABSTAINED: "Venter på mere information",
  COMPLETED: "Færdig",
  FAILED: "Fejlet",
};

function formatRetention(value: string | null) {
  if (!value) return "Ingen slette dato er aftalt endnu";
  return `Slettes automatisk ${new Date(value).toLocaleDateString("da-DK")}`;
}

function assetTitle(asset: AudioAsset) {
  return asset.assignment?.title ?? "Uden lektie";
}

export default function StudentAudioLibrary({
  assets,
  currentUserId,
  analysisJobs,
  analysisJobsError,
  playingId,
  canShare,
  onPlay,
  onStartAnalysis,
  onUpdateSharing,
  onDelete,
}: Props) {
  const [sort, setSort] = useState<SortMode>("newest");
  const [assignmentFilter, setAssignmentFilter] = useState("all");
  const [scopeFilter, setScopeFilter] = useState("all");
  const [sharingDraft, setSharingDraft] = useState<{ assetId: string; scope: SharingScope } | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<AudioAsset | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ownRecordings = useMemo(
    () => assets.filter((asset) => asset.kind === "STUDENT_RECORDING" && asset.uploaderId === currentUserId),
    [assets, currentUserId],
  );
  const assignments = useMemo(() => {
    const rows = new Map<string, string>();
    for (const asset of ownRecordings) {
      if (asset.assignmentId) rows.set(asset.assignmentId, assetTitle(asset));
    }
    return [...rows.entries()].map(([id, title]) => ({ id, title }));
  }, [ownRecordings]);
  const visibleAssets = useMemo(() => {
    const filtered = ownRecordings.filter((asset) => {
      if (assignmentFilter !== "all" && asset.assignmentId !== assignmentFilter) return false;
      if (scopeFilter !== "all" && asset.sharingScope !== scopeFilter) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sort === "oldest") return a.createdAt.localeCompare(b.createdAt);
      if (sort === "duration") return (b.durationSec ?? 0) - (a.durationSec ?? 0);
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [ownRecordings, assignmentFilter, scopeFilter, sort]);

  async function confirmSharing(asset: AudioAsset) {
    if (!sharingDraft || sharingDraft.assetId !== asset.id || busyId) return;
    setBusyId(asset.id);
    setError(null);
    try {
      await onUpdateSharing(asset, sharingDraft.scope);
      setSharingDraft(null);
    } catch {
      setError("Delingsændringen kunne ikke gemmes. Prøv igen.");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete(asset: AudioAsset) {
    if (busyId) return;
    setBusyId(asset.id);
    setError(null);
    try {
      await onDelete(asset);
      setDeleteCandidate(null);
      setSharingDraft(null);
    } catch {
      setError("Optagelsen kunne ikke slettes. Prøv igen.");
    } finally {
      setBusyId(null);
    }
  }

  return <div>
    <div className="head-actions student-audio-filters" style={{ marginTop: 12, marginBottom: 12 }}>
      <label>Sortering
        <select aria-label="Sortere optagelser" value={sort} onChange={(event) => setSort(event.target.value as SortMode)}>
          <option value="newest">Nyeste først</option>
          <option value="oldest">Ældste først</option>
          <option value="duration">Længst varighed</option>
        </select>
      </label>
      <label>Lektie
        <select aria-label="Filtrere efter lektie" value={assignmentFilter} onChange={(event) => setAssignmentFilter(event.target.value)}>
          <option value="all">Alle lektier</option>
          {assignments.map((assignment) => <option key={assignment.id} value={assignment.id}>{assignment.title}</option>)}
        </select>
      </label>
      <label>Deling
        <select aria-label="Filtrere efter deling" value={scopeFilter} onChange={(event) => setScopeFilter(event.target.value)}>
          <option value="all">Alle delingsstatusser</option>
          <option value="PRIVATE">Kun mig</option>
          <option value="TEACHER">Delt med lærer</option>
          <option value="ASSIGNMENT">Delt på lektien</option>
        </select>
      </label>
    </div>
    {error && <p className="task-desc" role="alert">{error}</p>}
    {ownRecordings.length === 0 ? <p className="task-desc">Ingen optagelser endnu – registrér din første øveoptagelse her.</p> : visibleAssets.length === 0 ? <p className="task-desc">Ingen optagelser matcher dine filtre.</p> : <div className="goal-list">{visibleAssets.map((asset) => {
      const job = analysisJobs?.find((candidate) => candidate.audioAssetId === asset.id);
      const draftScope = sharingDraft?.assetId === asset.id ? sharingDraft.scope : null;
      const availableScopes: SharingScope[] = ["PRIVATE"];
      if (canShare && asset.assignmentId) availableScopes.push("TEACHER", "ASSIGNMENT");
      if (asset.sharingScope !== "PRIVATE" && !availableScopes.includes(asset.sharingScope)) availableScopes.push(asset.sharingScope);
      return <article className="goal-item student-audio-item" key={asset.id} data-asset-id={asset.id}>
        <div>
          <strong>Min optagelse{asset.assignment ? ` · ${asset.assignment.title}` : ""}</strong>
          <small style={{ display: "block", opacity: 0.7 }}>
            {asset.format}{asset.durationSec ? ` · ${formatRecordedSeconds(asset.durationSec)}` : ""}
          </small>
          <small style={{ display: "block", marginTop: 5 }}>{formatRetention(asset.retentionUntil)}</small>
        </div>
        <div className="student-audio-actions">
          {job && <span className="mini-tag">{analysisPhaseLabels[job.phase] ?? analysisStatusLabels[job.status] ?? job.status}</span>}
          <span className="mini-tag">{asset.status === "UPLOADED" ? "Filen er gemt" : "Filen mangler"}</span>
          <span className="mini-tag">{sharingLabels[asset.sharingScope]}</span>
          {asset.checksum && <button type="button" className="text-link" onClick={() => onPlay(asset)}>{playingId === asset.id ? "Stop ■" : "Afspil ▶"}</button>}
          {asset.kind === "STUDENT_RECORDING" && asset.status === "UPLOADED" && !job && analysisJobs && !analysisJobsError && <button type="button" className="text-link" onClick={() => onStartAnalysis(asset)}>Send til gennemgang ↗</button>}
          <label>Deling for {assetTitle(asset)}
            <select
              aria-label={`Deling for ${assetTitle(asset)}`}
              value={draftScope ?? asset.sharingScope}
              disabled={busyId === asset.id}
              onChange={(event) => {
                const scope = event.target.value as SharingScope;
                setError(null);
                setSharingDraft(scope === asset.sharingScope ? null : { assetId: asset.id, scope });
              }}
            >
              {availableScopes.map((scope) => <option key={scope} value={scope}>{sharingLabels[scope]}</option>)}
            </select>
          </label>
          <button type="button" className="text-link" disabled={busyId === asset.id} onClick={() => { setDeleteCandidate(asset); setSharingDraft(null); setError(null); }}>Slet optagelse</button>
        </div>
        {draftScope && <div role="group" aria-label={`Bekræft delingsændring for ${assetTitle(asset)}`} style={{ marginTop: 8 }}>
          <p className="task-desc" role="alert">
            {draftScope === "PRIVATE" ? "Vil du tilbagekalde delingen? Læreren mister adgangen til denne optagelse." : `Vil du ændre delingen til “${sharingLabels[draftScope]}”?`}
          </p>
          <div className="head-actions">
            <button type="button" className="primary-small" disabled={busyId === asset.id} onClick={() => void confirmSharing(asset)}>{busyId === asset.id ? "Gemmer…" : draftScope === "PRIVATE" ? "Ja, tilbagekald deling" : "Bekræft delingsændring"}</button>
            <button type="button" className="text-link" disabled={busyId === asset.id} onClick={() => setSharingDraft(null)}>Annullér</button>
          </div>
        </div>}
        {deleteCandidate?.id === asset.id && <div role="group" aria-label={`Bekræft sletning af ${assetTitle(asset)}`} style={{ marginTop: 8 }}>
          <p className="task-desc" role="alert">Vil du slette optagelsen? Optagelsen og gennemgangen slettes. Din lærer beholder feedbacken uden optagelsen.</p>
          <div className="head-actions">
            <button type="button" className="primary-small" disabled={busyId === asset.id} onClick={() => void confirmDelete(asset)}>{busyId === asset.id ? "Sletter…" : "Ja, slet optagelse"}</button>
            <button type="button" className="text-link" disabled={busyId === asset.id} onClick={() => setDeleteCandidate(null)}>Annullér</button>
          </div>
        </div>}
      </article>;
    })}</div>}
    {analysisJobs === null && !analysisJobsError && <p className="task-desc" role="status">Henter status for gennemgangen…</p>}
    {analysisJobsError && <p className="task-desc" role="alert">Status for gennemgangen kunne ikke hentes. Prøv igen.</p>}
  </div>;
}
