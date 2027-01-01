"use client";

import { useState } from "react";
import type { Assignment, AudioAsset, PracticeSession } from "../../lib/auth";
import Metronome from "../metronome";
import { referenceAssetsForAssignment } from "../reference-audio";

export type PracticeCoachProps = {
  assignments: Assignment[];
  sessions: PracticeSession[];
  audioAssets: AudioAsset[];
  playingId: string | null;
  reflectionDrafts: Record<string, string>;
  onPlayAsset: (asset: AudioAsset) => void;
  onShowScore: (assignmentId: string) => void;
  onRecord: (assignmentId: string) => void;
  onStartSession: (assignmentId: string) => void;
  onToggleStep: (assignmentId: string, stepId: string, completed: boolean) => void;
  onSaveReflection: (assignmentId: string) => void;
  onFinishSession: (assignmentId: string) => void;
  onReflectionChange: (assignmentId: string, value: string) => void;
};

export default function PracticeCoach({
  assignments,
  sessions,
  audioAssets,
  playingId,
  reflectionDrafts,
  onPlayAsset,
  onShowScore,
  onRecord,
  onStartSession,
  onToggleStep,
  onSaveReflection,
  onFinishSession,
  onReflectionChange,
}: PracticeCoachProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const assignment = assignments.find((item) => item.id === selectedId) ?? assignments[0];
  if (!assignment) return null;

  const session = sessions.find((item) => item.assignmentId === assignment.id && !item.endedAt);
  const references = referenceAssetsForAssignment(audioAssets, assignment.id);
  const completedStepIds = new Set(
    (session?.progress ?? []).filter((item) => item.completed).map((item) => item.stepId),
  );
  const completedCount = assignment.steps.filter((step) => completedStepIds.has(step.id)).length;
  const nextStep = assignment.steps.find((step) => !completedStepIds.has(step.id));
  const reflection = reflectionDrafts[assignment.id] ?? "";

  return (
    <section className="panel practice-coach" id="ovecoach" aria-labelledby="ovecoach-title" style={{ marginTop: 16 }}>
      <div className="panel-head">
        <div>
          <span className="section-kicker">DIT ØVEPAS</span>
          <h2 className="panel-title" id="ovecoach-title">Dit guidede øvepas</h2>
          <p className="panel-hint">Én ting ad gangen. Du skal ikke have en voksen til at læse noderne for dig.</p>
        </div>
        <span className="mini-tag">Guidet øvning</span>
      </div>

      {assignments.length > 1 && (
        <label style={{ display: "grid", gap: 6, maxWidth: 420, marginBottom: 16, fontSize: 16, fontWeight: 700 }}>
          Vælg lektie
          <select
            aria-label="Vælg lektie til øvecoach"
            value={assignment.id}
            onChange={(event) => setSelectedId(event.target.value)}
            style={{ width: "100%", border: "1px solid var(--line)", borderRadius: 6, padding: 10, background: "#fff", color: "var(--ink)" }}
          >
            {assignments.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div>
          <h3 style={{ fontSize: 18, margin: "0 0 5px" }}>{assignment.title}</h3>
          {assignment.instructions && <p className="task-desc" style={{ margin: 0 }}>{assignment.instructions}</p>}
          {assignment.levelGoal && <p className="task-desc" style={{ margin: "5px 0 0" }}>Mål: {assignment.levelGoal.title}</p>}
        </div>
        <span className="mini-tag">{session ? `Øvepas i gang · ${completedCount}/${assignment.steps.length} trin` : "Klar til et nyt øvepas"}</span>
      </div>

      <ol style={{ listStyle: "none", padding: 0, margin: "20px 0 0", display: "grid", gap: 14 }}>
        <li style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
          <span className="mini-tag">1</span>
          <div style={{ flex: 1 }}>
            <strong style={{ fontSize: 18 }}>Lyt til en eksempeloptagelse</strong>
            {references.length > 0 ? (
              <div className="task-meta" style={{ marginTop: 7 }}>
                {references.map((asset, index) => (
                  <button
                    type="button"
                    key={asset.id}
                    className="text-link"
                    onClick={() => onPlayAsset(asset)}
                  >
                    {playingId === asset.id ? "Stop eksempeloptagelse ■" : `Hør eksempeloptagelse${references.length > 1 ? ` ${index + 1}` : ""} ▶`}
                  </button>
                ))}
              </div>
            ) : (
              <p className="task-desc">Din lærer har ikke delt en eksempeloptagelse til denne lektie endnu.</p>
            )}
          </div>
        </li>

        <li style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
          <span className="mini-tag">2</span>
          <div style={{ flex: 1 }}>
            <strong style={{ fontSize: 18 }}>Se noderne og tastaturet</strong>
            {assignment.pieceVersion ? (
              <div style={{ marginTop: 7 }}>
                <button type="button" className="text-link" onClick={() => onShowScore(assignment.id)}>
                  Åbn noder og tastatur ↗
                </button>
              </div>
            ) : (
              <p className="task-desc">Der er ikke knyttet noder til denne lektie endnu.</p>
            )}
          </div>
        </li>

        <li style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
          <span className="mini-tag">3</span>
          <div style={{ flex: 1 }}>
            <strong style={{ fontSize: 18 }}>Øv i dit eget tempo</strong>
            <div style={{ marginTop: 8 }}><Metronome label="Metronom til øvepasset" /></div>
            {!session ? (
              <button type="button" className="primary-small" style={{ marginTop: 10 }} onClick={() => onStartSession(assignment.id)}>
                Start øvepas
              </button>
            ) : assignment.steps.length > 0 ? (
              <p className="task-desc" style={{ marginTop: 10 }}>
                {nextStep ? `Næste trin: ${nextStep.position}. ${nextStep.title}` : "Alle trin er markeret. Du kan optage dit spil og skrive, hvad der gik godt."}
              </p>
            ) : null}
          </div>
        </li>

        <li style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
          <span className="mini-tag">4</span>
          <div style={{ flex: 1 }}>
            <strong style={{ fontSize: 18 }}>Markér dine øvetrin</strong>
            {assignment.steps.length > 0 ? (
              <div className="task-list" style={{ marginTop: 8 }}>
                {assignment.steps.map((step) => {
                  const checked = completedStepIds.has(step.id);
                  return (
                    <label className="task-card" key={step.id} style={{ boxShadow: "none", padding: "9px 12px" }}>
                      <input
                        className="task-check"
                        type="checkbox"
                        checked={checked}
                        disabled={!session}
                        onChange={(event) => onToggleStep(assignment.id, step.id, event.target.checked)}
                      />
                      <span className="task-content">
                        <span className="task-title" style={{ display: "block", fontSize: 18 }}>{step.position}. {step.title}</span>
                        {step.instruction && <span className="task-desc" style={{ display: "block" }}>{step.instruction}</span>}
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <p className="task-desc" style={{ marginTop: 6 }}>Denne lektie har ingen øvetrin endnu.</p>
            )}
            {!session && assignment.steps.length > 0 && <p className="task-desc">Start øvepasset for at markere trinene.</p>}
          </div>
        </li>

        <li style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
          <span className="mini-tag">5</span>
          <div style={{ flex: 1 }}>
            <strong style={{ fontSize: 18 }}>Optag og fortæl</strong>
            <div className="task-meta" style={{ marginTop: 7 }}>
              <button type="button" className="text-link" onClick={() => onRecord(assignment.id)}>Optag mit spil ↗</button>
            </div>
            {session ? (
              <div style={{ marginTop: 10 }}>
                <textarea
                  className="reflection"
                  aria-label="Din tekst til øvepasset"
                  value={reflection}
                  onChange={(event) => onReflectionChange(assignment.id, event.target.value)}
                  placeholder="Hvad gik godt? Hvad vil du øve næste gang?"
                />
                <div className="head-actions" style={{ marginTop: 8 }}>
                  <button type="button" className="primary-small" disabled={!reflection.trim()} onClick={() => onSaveReflection(assignment.id)}>
                    Gem din tekst
                  </button>
                  <button type="button" className="primary-small" onClick={() => onFinishSession(assignment.id)}>
                    Afslut øvepas
                  </button>
                </div>
              </div>
            ) : (
              <p className="task-desc" style={{ marginTop: 7 }}>Start et øvepas for at skrive, hvad der gik godt.</p>
            )}
          </div>
        </li>
      </ol>

      <div className="feedback-card">
        <strong>Om feedback fra PIL</strong>
        <p>PIL kan ikke altid vide, om du spiller rigtigt. Øvecoach hjælper dig ét trin ad gangen. Din lærer kan give dig den endelige vurdering.</p>
      </div>
    </section>
  );
}
