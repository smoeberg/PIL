"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { decideTeacherInterpretation, fetchAudioAssetFile, fetchTeacherAnalysisJobs, type TeacherAnalysisInterpretation, type TeacherAnalysisJob } from "../../lib/auth";

type Filter = "ALL" | "PENDING" | "COMPLETED" | "DECIDED";
const jobLabels: Record<TeacherAnalysisJob["status"], string> = { PENDING: "Afventer", RUNNING: "Analyseres", COMPLETED: "Analyse klar", FAILED: "Fejlet" };
const phaseLabels: Record<TeacherAnalysisJob["phase"], string> = {
  QUEUED: "I kø",
  RUNNING: "Starter",
  TRANSCRIBING: "Transskriberer",
  ALIGNING: "Matcher mod noder",
  ANALYZING: "Analyserer",
  RETRYING: "Prøver igen",
  ABSTAINED: "Afstod – mangler sikker evidens",
  COMPLETED: "Færdig",
  FAILED: "Fejlet",
};
const decisionLabels: Record<TeacherAnalysisInterpretation["status"], string> = { SUGGESTED: "Afventer faglig vurdering", ACCEPTED: "Godkendt", ADJUSTED: "Justeret af underviser", REJECTED: "Afvist", REQUEST_MORE_EVIDENCE: "Afventer mere evidens" };

function confidence(value: number | null) {
  return value === null ? "Konfidens ikke oplyst" : `Modelkonfidens ${Math.round(value * 100)} %`;
}

export default function TeacherAnalysisReview() {
  const [jobs, setJobs] = useState<TeacherAnalysisJob[]>([]);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [audioSources, setAudioSources] = useState<Record<string, string>>({});
  const [audioLoading, setAudioLoading] = useState<string | null>(null);
  const audioUrls = useRef<Record<string, string>>({});

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try { setJobs(await fetchTeacherAnalysisJobs()); }
    catch { setError("Analyseoversigten kunne ikke hentes. Prøv igen."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => () => { Object.values(audioUrls.current).forEach((url) => URL.revokeObjectURL(url)); }, []);

  const loadAudio = async (job: TeacherAnalysisJob) => {
    const assetId = job.audioAsset.id;
    if (audioUrls.current[assetId]) { setAudioSources((current) => ({ ...current, [assetId]: audioUrls.current[assetId] })); return; }
    setAudioLoading(job.id);
    try {
      const blob = await fetchAudioAssetFile(assetId);
      const url = URL.createObjectURL(blob);
      audioUrls.current[assetId] = url;
      setAudioSources((current) => ({ ...current, [assetId]: url }));
    } catch { setNotice("Elevoptagelsen kunne ikke hentes. Kontrollér delingsadgangen, og prøv igen."); }
    finally { setAudioLoading(null); }
  };

  const decide = async (job: TeacherAnalysisJob, item: TeacherAnalysisInterpretation, status: "ACCEPTED" | "ADJUSTED" | "REJECTED" | "REQUEST_MORE_EVIDENCE") => {
    const adjustedText = drafts[item.id] ?? item.adjustedSuggestion ?? item.suggestion;
    if (status === "ADJUSTED" && !adjustedText.trim()) { setNotice("Skriv den faglige justering, før du gemmer."); return; }
    setBusy(item.id);
    setNotice(null);
    try {
      await decideTeacherInterpretation(job.id, item.id, { status, ...(status === "ADJUSTED" ? { adjustedText: adjustedText.trim() } : {}) });
      setNotice(status === "ACCEPTED" ? "Forslaget er godkendt." : status === "ADJUSTED" ? "Din justering er gemt." : status === "REJECTED" ? "Forslaget er afvist." : "Der er anmodet om mere evidens. Der sendes ikke feedback til eleven.");
      await refresh();
    } catch { setNotice("Beslutningen kunne ikke gemmes. Prøv igen."); }
    finally { setBusy(null); }
  };

  const visible = jobs.filter((job) => {
    if (filter === "PENDING") return job.interpretations.some((item) => item.status === "SUGGESTED");
    if (filter === "COMPLETED") return job.status === "COMPLETED";
    if (filter === "DECIDED") return job.interpretations.some((item) => item.status !== "SUGGESTED");
    return true;
  });

  return (
    <section className="panel analysis-review" id="ai-analyse">
      <div className="panel-head">
        <div><p className="section-kicker">FAGLIG KVALITETSSIKRING</p><h2 className="panel-title">Elevoptagelser og AI-analyser</h2><p className="panel-hint">AI-forslag bliver ikke til elevfeedback, før du har vurderet dem.</p></div>
        <button className="text-link" type="button" disabled={loading} onClick={() => void refresh()}>Opdater</button>
      </div>
      <div className="analysis-review-filters" aria-label="Filtrér analyser">
        {([["ALL","Alle"],["PENDING","Afventer vurdering"],["COMPLETED","Analyse klar"],["DECIDED","Vurderet"]] as const).map(([value,label]) =>
          <button key={value} type="button" className={filter === value ? "filter-chip selected" : "filter-chip"} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
      </div>
      {loading && <p className="task-desc" role="status">Henter analyser…</p>}
      {error && <p className="analysis-review-message" role="alert">{error} <button className="text-link" type="button" onClick={() => void refresh()}>Prøv igen</button></p>}
      {!loading && !error && visible.length === 0 && <div className="empty-state">Ingen analyser i denne visning endnu.</div>}
      <div className="analysis-job-list">
        {visible.map((job) => {
          const assignment = job.audioAsset.assignment;
          const student = assignment?.relationship?.student;
          return <article className="analysis-job" key={job.id}>
            <div className="analysis-job-heading"><div><h3>{student?.displayName ?? "Elev"} <span>· {assignment?.title ?? "Lektie"}</span></h3><p>{job.audioAsset.durationSec ? `${Math.floor(job.audioAsset.durationSec / 60)}:${String(job.audioAsset.durationSec % 60).padStart(2,"0")} min. · ` : ""}{new Date(job.createdAt).toLocaleString("da-DK")} · {phaseLabels[job.phase] ?? jobLabels[job.status]}</p></div><span className={`analysis-status analysis-status-${job.status.toLowerCase()}`}>{jobLabels[job.status]}</span></div>
            <div className="analysis-audio-control"><button className="secondary-small" type="button" disabled={audioLoading === job.id} onClick={() => void loadAudio(job)}>{audioLoading === job.id ? "Henter optagelse…" : audioSources[job.audioAsset.id] ? "Opdatér lydafspiller" : "Hent elevoptagelse"}</button>{audioSources[job.audioAsset.id] && <audio controls preload="metadata" src={audioSources[job.audioAsset.id]}>Din browser understøtter ikke lydafspilning.</audio>}</div>
            {job.status === "PENDING" || job.status === "RUNNING" ? <p className="task-desc">Analysefase: {phaseLabels[job.phase] ?? job.phase}.</p> : null}
            {job.phase === "ABSTAINED" && <p className="task-desc">Pil har afstået fra at konkludere, fordi evidensen ikke er tilstrækkelig sikker. Der sendes ikke automatisk feedback til eleven.</p>}
            {job.status === "FAILED" && <p className="analysis-review-message">Analysen kunne ikke gennemføres.</p>}
            {job.observations.length > 0 && <details className="analysis-observations"><summary>Se {job.observations.length} registrerede observationer</summary>
              {job.observations.map((observation) => <div className="analysis-observation" key={observation.id}><strong>{observation.kind}</strong><span>{confidence(observation.confidence)}</span><pre>{observation.payload == null ? "Ingen detaljer." : typeof observation.payload === "string" ? observation.payload : JSON.stringify(observation.payload, null, 2)}</pre></div>)}
            </details>}
            {job.interpretations.length === 0 && job.status === "COMPLETED" && <p className="task-desc">Analysen er afsluttet uden AI-fortolkninger.</p>}
            {job.interpretations.map((item) => <div className="analysis-interpretation" key={item.id}>
              <div className="analysis-interpretation-meta"><span>{decisionLabels[item.status]}</span><span>{confidence(item.confidence)}</span></div>
              <p className="analysis-suggestion">{item.suggestion}</p>
              {item.status === "ADJUSTED" && item.adjustedSuggestion && <p className="analysis-adjusted"><strong>Underviserens justering:</strong> {item.adjustedSuggestion}</p>}
              {item.status === "SUGGESTED" || item.status === "ADJUSTED" ? <div className="analysis-decision">
                <label htmlFor={`analysis-draft-${item.id}`}>Faglig justering</label>
                <textarea id={`analysis-draft-${item.id}`} value={drafts[item.id] ?? item.adjustedSuggestion ?? item.suggestion} onChange={(event) => setDrafts((current) => ({...current,[item.id]:event.target.value}))}/>
                <div className="analysis-decision-actions">
                  <button className="primary-small" type="button" disabled={busy === item.id} onClick={() => void decide(job,item,"ACCEPTED")}>Godkend forslag</button>
                  <button className="secondary-small" type="button" disabled={busy === item.id} onClick={() => void decide(job,item,"ADJUSTED")}>Gem justering</button>
                  <button className="text-link" type="button" disabled={busy === item.id} onClick={() => void decide(job,item,"REJECTED")}>Afvis forslag</button>
                  <button className="text-link" type="button" disabled={busy === item.id} onClick={() => void decide(job,item,"REQUEST_MORE_EVIDENCE")}>Bed om mere evidens</button>
                </div>
              </div> : <p className="analysis-decision-closed">{item.status === "REJECTED" || item.status === "ACCEPTED" ? "Endeligt besluttet." : item.status === "REQUEST_MORE_EVIDENCE" ? "Afventer mere evidens; ingen elevfeedback er sendt." : "Justeret af underviser."}</p>}
            </div>)}
          </article>;
        })}
      </div>
      {notice && <p className="analysis-review-message" role="status">{notice}</p>}
    </section>
  );
}
