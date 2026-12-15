"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  decideScoreLayerProposal,
  fetchScoreLayers,
  fetchScoreStructure,
  postScoreLayerProposal,
  postScoreLayerRevision,
  type ScoreCorrectionInput,
  type ScoreLayer,
  type ScoreLayerEntry,
  type ScoreLayersResponse,
} from "../lib/auth";
import { measureLabel, type ScoreMeasure, type ScoreStructure } from "./score-events";
import { scoreEntryLabel, scoreEventLabel, scorePitchLabel } from "./score-layer-labels";

const STEPS = ["C", "D", "E", "F", "G", "A", "B"] as const;
const ALTERS: { value: number; label: string }[] = [
  { value: -1, label: "b (ned)" },
  { value: 0, label: "ingen fortegn" },
  { value: 1, label: "# (op)" },
];

type PanelProps = {
  assignmentId: string;
  pieceVersionId: string;
  pieceTitle: string;
  role: "teacher" | "student";
  userId: string;
};

export default function ScoreLayersPanel({ assignmentId, pieceVersionId, pieceTitle, role, userId }: PanelProps) {
  const [data, setData] = useState<ScoreLayersResponse | null>(null);
  const [structure, setStructure] = useState<ScoreStructure | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pitchStep, setPitchStep] = useState<(typeof STEPS)[number]>("C");
  const [pitchAlter, setPitchAlter] = useState(0);
  const [pitchOctave, setPitchOctave] = useState(4);
  const [correctionEventId, setCorrectionEventId] = useState("");
  const [annotationText, setAnnotationText] = useState("");
  const [annotationMeasureId, setAnnotationMeasureId] = useState("");
  const [proposalReason, setProposalReason] = useState("");
  const [proposalTarget, setProposalTarget] = useState<string | null>(null);
  const [proposalStep, setProposalStep] = useState<(typeof STEPS)[number]>("C");
  const [proposalAlter, setProposalAlter] = useState(0);
  const [proposalOctave, setProposalOctave] = useState(4);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [layers, scoreStructure] = await Promise.all([
        fetchScoreLayers(assignmentId),
        fetchScoreStructure(pieceVersionId),
      ]);
      setData(layers);
      setStructure(scoreStructure);
    } catch {
      setError("Nodevia-lagene kunne ikke hentes. Prøv igen.");
    } finally {
      setLoading(false);
    }
  }, [assignmentId, pieceVersionId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const teacherLayer = data?.layers.find((layer) => layer.kind === "TEACHER");
  const studentLayer = data?.layers.find((layer) => layer.kind === "STUDENT");
  const measures = useMemo<ScoreMeasure[]>(
    () => (structure?.measures ?? []) as ScoreMeasure[],
    [structure],
  );
  const events = structure?.events ?? [];
  const currentStudentEntries = studentLayer
    ? studentLayer.revisions.find((revision) => revision.revision === studentLayer.currentRevision)?.content.entries ?? []
    : [];
  const pendingProposals = (studentLayer?.proposals ?? []).filter((proposal) => proposal.status === "PENDING");
  const decidedProposals = (studentLayer?.proposals ?? []).filter((proposal) => proposal.status !== "PENDING");

  const revisionAuthorLabel = (layer: ScoreLayer, revision: { createdById: string }) => {
    if (layer.kind === "TEACHER") return revision.createdById === userId ? "af dig (læreren)" : "af læreren";
    return revision.createdById === userId ? "af dig" : "af eleven";
  };

  const stale = () => setNotice("Nodevia-laget er ændret et andet sted. Genindlæs, før du prøver igen.");

  async function addCorrection() {
    const event = events.find((item) => item.id === correctionEventId);
    if (!event || !event.pitch || !studentLayer) return;
    const entry: ScoreCorrectionInput = {
      id: crypto.randomUUID(),
      type: "correction",
      operation: "set_pitch",
      target: {
        type: "event",
        pieceVersionId,
        partId: event.partId,
        measureId: event.measureId,
        staffId: event.staffId,
        voiceId: event.voiceId,
        eventId: event.id,
      },
      pitch: { step: pitchStep, alter: pitchAlter, octave: pitchOctave },
    };
    setBusy("correction");
    setNotice(null);
    try {
      await postScoreLayerRevision(assignmentId, "student", studentLayer.currentRevision, {
        schema: "pil.score-layer-content",
        version: 1,
        entries: [...currentStudentEntries, entry],
      });
      setNotice("Din rettelse er gemt som den nye gældende revision.");
      await refresh();
    } catch (err) {
      if (err instanceof Error && err.message.includes("(409)")) stale();
      else setNotice("Rettelsen kunne ikke gemmes. Prøv igen.");
    } finally {
      setBusy(null);
    }
  }

  async function addAnnotation() {
    const measure = measures.find((item) => item.id === annotationMeasureId);
    if (!measure || !annotationText.trim() || !studentLayer) return;
    const entry: ScoreLayerEntry = {
      id: crypto.randomUUID(),
      type: "annotation",
      anchor: { type: "measure", pieceVersionId, partId: measure.partId, measureId: measure.id },
      kind: "comment",
      text: annotationText.trim(),
    };
    setBusy("annotation");
    setNotice(null);
    try {
      await postScoreLayerRevision(assignmentId, "student", studentLayer.currentRevision, {
        schema: "pil.score-layer-content",
        version: 1,
        entries: [...currentStudentEntries, entry],
      });
      setAnnotationText("");
      setNotice("Din note er gemt i elevlaget.");
      await refresh();
    } catch (err) {
      if (err instanceof Error && err.message.includes("(409)")) stale();
      else setNotice("Noten kunne ikke gemmes. Prøv igen.");
    } finally {
      setBusy(null);
    }
  }

  async function decide(proposalId: string, decision: "accept" | "reject") {
    setBusy(proposalId);
    setNotice(null);
    try {
      await decideScoreLayerProposal(assignmentId, proposalId, decision);
      setNotice(decision === "accept"
        ? "Forslaget er godkendt – elevlaget har fået en ny gældende revision."
        : "Forslaget er afvist – dit nodevia er uændret.");
      await refresh();
    } catch (err) {
      if (err instanceof Error && err.message.includes("(409)")) {
        setNotice("Forslaget er forældet, fordi elevlaget er ændret. Forslaget er markeret som udløbet.");
        await refresh();
      } else setNotice("Beslutningen kunne ikke gemmes. Prøv igen.");
    } finally {
      setBusy(null);
    }
  }

  async function submitProposal(targetEntry: ScoreLayerEntry) {
    if (!targetEntry.target || !studentLayer) return;
    const change: ScoreCorrectionInput = {
      id: crypto.randomUUID(),
      type: "correction",
      operation: "set_pitch",
      target: targetEntry.target,
      pitch: { step: proposalStep, alter: proposalAlter, octave: proposalOctave },
    };
    setBusy(`proposal-${targetEntry.id}`);
    setNotice(null);
    try {
      await postScoreLayerProposal(
        assignmentId,
        studentLayer.currentRevision,
        { schema: "pil.score-layer-proposal", version: 1, targetEntryId: targetEntry.id, changes: [change] },
        proposalReason.trim() || undefined,
      );
      setProposalTarget(null);
      setProposalReason("");
      setNotice("Dit forslag er sendt – eleven beslutter selv, om det skal gælde.");
      await refresh();
    } catch (err) {
      if (err instanceof Error && err.message.includes("(409)")) stale();
      else setNotice("Forslaget kunne ikke sendes. Prøv igen.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="score-layers-panel" style={{ marginTop: 12 }}>
      <h3 style={{ fontSize: 16, margin: "8px 0" }}>Nodevia-lag · {pieceTitle}</h3>
      <p className="task-desc">
        Grundnoden er låst. {role === "student"
          ? "Dine rettelser ligger i dit eget lag, og lærerens forslag gælder først, når du godkender dem."
          : "Lærerlaget er dine noter, og forslag til elevens rettelser kræver elevens beslutning."}
      </p>
      {loading && <p className="task-desc" role="status">Henter nodevia-lag…</p>}
      {error && <p className="task-desc" role="alert">{error} <button className="text-link" type="button" onClick={() => void refresh()}>Prøv igen</button></p>}
      {notice && <p className="task-desc" role="status">{notice}</p>}
      {!loading && !error && data && <>
        {pendingProposals.length > 0 && role === "student" && <div style={{ marginBottom: 12 }}>
          <strong>Forslag fra din lærer</strong>
          {pendingProposals.map((proposal) => {
            const target = currentStudentEntries.find((entry) => entry.id === proposal.changes.targetEntryId);
            return <div className="goal-item" key={proposal.id}>
              <span>
                <strong>{scoreEntryLabel(target ?? { id: "", type: "correction" }, measures)}</strong>
                {" → "}{proposal.changes.changes.map((change) => change.operation === "set_pitch" ? scorePitchLabel(change.pitch) : change.operation).join(", ")}
                {proposal.reason && <><br /><small style={{ opacity: 0.7 }}>Begrundelse: {proposal.reason}</small></>}
              </span>
              <span style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <button className="primary-small" type="button" disabled={busy === proposal.id} onClick={() => void decide(proposal.id, "accept")}>Godkend</button>
                <button className="text-link" type="button" disabled={busy === proposal.id} onClick={() => void decide(proposal.id, "reject")}>Afvis</button>
              </span>
            </div>;
          })}
        </div>}

        <div className="goal-list" style={{ marginBottom: 12 }}>
          <strong>Lærerlaget (revision {teacherLayer?.currentRevision ?? "–"})</strong>
          {(() => {
            const entries = teacherLayer?.revisions.find((revision) => revision.revision === teacherLayer.currentRevision)?.content.entries ?? [];
            return entries.length > 0
              ? entries.map((entry) => <div className="goal-item" key={entry.id}><span>{scoreEntryLabel(entry, measures)}</span></div>)
              : <div className="goal-item"><span className="task-desc">Ingen lærernoter på dette forløb.</span></div>;
          })()}
        </div>

        <div className="goal-list" style={{ marginBottom: 12 }}>
          <strong>Elevlaget – gældende revision {studentLayer?.currentRevision ?? "–"}</strong>
          {currentStudentEntries.length > 0
            ? currentStudentEntries.map((entry) => <div className="goal-item" key={entry.id}>
                <span>{scoreEntryLabel(entry, measures)}</span>
                {role === "teacher" && entry.type === "correction" && entry.operation === "set_pitch" && entry.target && (proposalTarget !== entry.id
                  ? <button className="text-link" type="button" onClick={() => setProposalTarget(entry.id)}>Foreslå rettelse</button>
                  : <span style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      <select aria-label="Trin" value={proposalStep} onChange={(event) => setProposalStep(event.target.value as (typeof STEPS)[number])}>
                        {STEPS.map((step) => <option key={step} value={step}>{step}</option>)}
                      </select>
                      <select aria-label="Fortegn" value={proposalAlter} onChange={(event) => setProposalAlter(Number(event.target.value))}>
                        {ALTERS.map((alter) => <option key={alter.value} value={alter.value}>{alter.label}</option>)}
                      </select>
                      <select aria-label="Oktav" value={proposalOctave} onChange={(event) => setProposalOctave(Number(event.target.value))}>
                        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((octave) => <option key={octave} value={octave}>{octave}</option>)}
                      </select>
                      <input aria-label="Begrundelse" placeholder="Begrundelse (valgfri)" value={proposalReason} onChange={(event) => setProposalReason(event.target.value)} style={{ maxWidth: 180 }}/>
                      <button className="primary-small" type="button" disabled={busy === `proposal-${entry.id}`} onClick={() => void submitProposal(entry)}>Send</button>
                      <button className="text-link" type="button" onClick={() => setProposalTarget(null)}>Annullér</button>
                    </span>)}
              </div>)
            : <div className="goal-item"><span className="task-desc">Ingen rettelser i elevlaget endnu.</span></div>}
        </div>

        {decidedProposals.length > 0 && <div className="goal-list" style={{ marginBottom: 12 }}>
          <strong>Besluttede forslag</strong>
          {decidedProposals.map((proposal) => <div className="goal-item" key={proposal.id}>
            <span>
              {proposal.changes.changes.map((change) => change.operation === "set_pitch" ? `tone → ${scorePitchLabel(change.pitch)}` : change.operation).join(", ")}
              <small style={{ opacity: 0.7 }}> · {proposal.status === "ACCEPTED" ? "godkendt" : proposal.status === "REJECTED" ? "afvist" : "udløbet"}{proposal.decidedAt ? ` ${new Date(proposal.decidedAt).toLocaleDateString("da-DK")}` : ""}</small>
            </span>
          </div>)}
        </div>}

        {studentLayer && role === "student" && <details style={{ marginBottom: 12 }}>
          <summary>Tilføj rettelse eller note i mit lag</summary>
          <div className="composer-form" style={{ marginTop: 8 }}>
            <label>Rettelse af tonehøjde
              <select value={correctionEventId} onChange={(event) => setCorrectionEventId(event.target.value)}>
                <option value="" disabled>Vælg node i noderne</option>
                {events.filter((event) => event.pitch).map((event) => <option key={event.id} value={event.id}>{scoreEventLabel(event)}</option>)}
              </select>
            </label>
            <label>Ny tonehøjde
              <span style={{ display: "flex", gap: 8 }}>
                <select aria-label="Trin" value={pitchStep} onChange={(event) => setPitchStep(event.target.value as (typeof STEPS)[number])}>
                  {STEPS.map((step) => <option key={step} value={step}>{step}</option>)}
                </select>
                <select aria-label="Fortegn" value={pitchAlter} onChange={(event) => setPitchAlter(Number(event.target.value))}>
                  {ALTERS.map((alter) => <option key={alter.value} value={alter.value}>{alter.label}</option>)}
                </select>
                <select aria-label="Oktav" value={pitchOctave} onChange={(event) => setPitchOctave(Number(event.target.value))}>
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((octave) => <option key={octave} value={octave}>{octave}</option>)}
                </select>
              </span>
            </label>
            <button className="primary-small" type="button" disabled={!correctionEventId || busy === "correction"} onClick={() => void addCorrection()}>Gem rettelse</button>
            <label>Egen note på noderne
              <span style={{ display: "flex", gap: 8 }}>
                <select aria-label="Takt" value={annotationMeasureId} onChange={(event) => setAnnotationMeasureId(event.target.value)}>
                  <option value="" disabled>Vælg takt</option>
                  {measures.map((measure) => <option key={measure.id} value={measure.id}>Takt {measureLabel(measure)}</option>)}
                </select>
                <input aria-label="Notetekst" placeholder="Fx husk b for hvornår?" value={annotationText} onChange={(event) => setAnnotationText(event.target.value)} style={{ flex: 1 }}/>
              </span>
            </label>
            <button className="primary-small" type="button" disabled={!annotationMeasureId || !annotationText.trim() || busy === "annotation"} onClick={() => void addAnnotation()}>Gem note</button>
          </div>
        </details>}

        {teacherLayer && role === "teacher" && <details style={{ marginBottom: 12 }}>
          <summary>Tilføj note i lærerlaget</summary>
          <div className="composer-form" style={{ marginTop: 8 }}>
            <label>Egen note på noderne
              <span style={{ display: "flex", gap: 8 }}>
                <select aria-label="Takt" value={annotationMeasureId} onChange={(event) => setAnnotationMeasureId(event.target.value)}>
                  <option value="" disabled>Vælg takt</option>
                  {measures.map((measure) => <option key={measure.id} value={measure.id}>Takt {measureLabel(measure)}</option>)}
                </select>
                <input aria-label="Notetekst" placeholder="Fx spil roligt her" value={annotationText} onChange={(event) => setAnnotationText(event.target.value)} style={{ flex: 1 }}/>
              </span>
            </label>
            <button className="primary-small" type="button" disabled={!annotationMeasureId || !annotationText.trim() || busy === "annotation"} onClick={() => void addTeacherAnnotation()}>Gem note</button>
          </div>
        </details>}

        {data.layers.map((layer) => <details key={layer.id}>
          <summary>Historik: {layer.kind === "TEACHER" ? "lærerlaget" : "elevlaget"} ({layer.revisions.length} revisioner)</summary>
          <ol className="student-history-list">
            {layer.revisions.map((revision) => <li className="student-history-item" key={revision.id}>
              <span className="student-history-dot" aria-hidden="true"/>
              <div>
                <strong>Revision {revision.revision}</strong>
                <span>{revision.content.entries.length} indgange · oprettet {revisionAuthorLabel(layer, revision)} {new Date(revision.createdAt).toLocaleDateString("da-DK")}</span>
              </div>
            </li>)}
          </ol>
        </details>)}
      </>}
    </div>
  );

  async function addTeacherAnnotation() {
    const measure = measures.find((item) => item.id === annotationMeasureId);
    if (!measure || !annotationText.trim() || !teacherLayer) return;
    const teacherEntries = teacherLayer.revisions.find((revision) => revision.revision === teacherLayer.currentRevision)?.content.entries ?? [];
    const entry: ScoreLayerEntry = {
      id: crypto.randomUUID(),
      type: "annotation",
      anchor: { type: "measure", pieceVersionId, partId: measure.partId, measureId: measure.id },
      kind: "instruction",
      text: annotationText.trim(),
    };
    setBusy("annotation");
    setNotice(null);
    try {
      await postScoreLayerRevision(assignmentId, "teacher", teacherLayer.currentRevision, {
        schema: "pil.score-layer-content",
        version: 1,
        entries: [...teacherEntries, entry],
      });
      setAnnotationText("");
      setNotice("Din note er gemt i lærerlaget.");
      await refresh();
    } catch (err) {
      if (err instanceof Error && err.message.includes("(409)")) stale();
      else setNotice("Noten kunne ikke gemmes. Prøv igen.");
    } finally {
      setBusy(null);
    }
  }
}
