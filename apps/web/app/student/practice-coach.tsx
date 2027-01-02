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
    <section className="panel practice-coach portal-mt-16" id="ovecoach" aria-labelledby="ovecoach-title">
      <div className="panel-head">
        <div>
          <span className="section-kicker">DIT ØVEPAS</span>
          <h2 className="panel-title" id="ovecoach-title">Dit guidede øvepas</h2>
          <p className="panel-hint">Én ting ad gangen. Du skal ikke have en voksen til at læse noderne for dig.</p>
        </div>
        <span className="mini-tag">Guidet øvning</span>
      </div>

      {assignments.length > 1 && (
        <label className="portal-select-field">
          Vælg lektie
          <select
            aria-label="Vælg lektie til øvecoach"
            value={assignment.id}
            onChange={(event) => setSelectedId(event.target.value)}
            className="portal-select"
          >
            {assignments.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
      )}

      <div className="portal-row-between portal-align-start">
        <div>
          <h3 className="portal-heading-18">{assignment.title}</h3>
          {assignment.instructions && <p className="task-desc portal-no-margin">{assignment.instructions}</p>}
          {assignment.levelGoal && <p className="task-desc portal-mt-5">Mål: {assignment.levelGoal.title}</p>}
        </div>
        <span className="mini-tag">{session ? `Øvepas i gang · ${completedCount}/${assignment.steps.length} trin` : "Klar til et nyt øvepas"}</span>
      </div>

      <ol className="portal-coach-steps">
        <li className="portal-row-start">
          <span className="mini-tag">1</span>
          <div className="portal-grow">
            <strong className="portal-text-18">Lyt til en eksempeloptagelse</strong>
            {references.length > 0 ? (
              <div className="task-meta portal-mt-7">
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

        <li className="portal-row-start">
          <span className="mini-tag">2</span>
          <div className="portal-grow">
            <strong className="portal-text-18">Se noderne og tastaturet</strong>
            {assignment.pieceVersion ? (
              <div className="portal-mt-7">
                <button type="button" className="text-link" onClick={() => onShowScore(assignment.id)}>
                  Åbn noder og tastatur ↗
                </button>
              </div>
            ) : (
              <p className="task-desc">Der er ikke knyttet noder til denne lektie endnu.</p>
            )}
          </div>
        </li>

        <li className="portal-row-start">
          <span className="mini-tag">3</span>
          <div className="portal-grow">
            <strong className="portal-text-18">Øv i dit eget tempo</strong>
            <div className="portal-mt-8"><Metronome label="Metronom til øvepasset" /></div>
            {!session ? (
              <button type="button" className="primary-small portal-mt-10" onClick={() => onStartSession(assignment.id)}>
                Start øvepas
              </button>
            ) : assignment.steps.length > 0 ? (
              <p className="task-desc portal-mt-10">
                {nextStep ? `Næste trin: ${nextStep.position}. ${nextStep.title}` : "Alle trin er markeret. Du kan optage dit spil og skrive, hvad der gik godt."}
              </p>
            ) : null}
          </div>
        </li>

        <li className="portal-row-start">
          <span className="mini-tag">4</span>
          <div className="portal-grow">
            <strong className="portal-text-18">Markér dine øvetrin</strong>
            {assignment.steps.length > 0 ? (
              <div className="task-list portal-mt-8">
                {assignment.steps.map((step) => {
                  const checked = completedStepIds.has(step.id);
                  return (
                    <label className="task-card portal-coach-task" key={step.id}>
                      <input
                        className="task-check"
                        type="checkbox"
                        checked={checked}
                        disabled={!session}
                        onChange={(event) => onToggleStep(assignment.id, step.id, event.target.checked)}
                      />
                      <span className="task-content">
                        <span className="task-title portal-block portal-text-18">{step.position}. {step.title}</span>
                        {step.instruction && <span className="task-desc portal-block">{step.instruction}</span>}
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <p className="task-desc portal-mt-6">Denne lektie har ingen øvetrin endnu.</p>
            )}
            {!session && assignment.steps.length > 0 && <p className="task-desc">Start øvepasset for at markere trinene.</p>}
          </div>
        </li>

        <li className="portal-row-start">
          <span className="mini-tag">5</span>
          <div className="portal-grow">
            <strong className="portal-text-18">Optag og fortæl</strong>
            <div className="task-meta portal-mt-7">
              <button type="button" className="text-link" onClick={() => onRecord(assignment.id)}>Optag mit spil ↗</button>
            </div>
            {session ? (
              <div className="portal-mt-10">
                <textarea
                  className="reflection"
                  aria-label="Din tekst til øvepasset"
                  value={reflection}
                  onChange={(event) => onReflectionChange(assignment.id, event.target.value)}
                  placeholder="Hvad gik godt? Hvad vil du øve næste gang?"
                />
                <div className="head-actions portal-mt-8">
                  <button type="button" className="primary-small" disabled={!reflection.trim()} onClick={() => onSaveReflection(assignment.id)}>
                    Gem din tekst
                  </button>
                  <button type="button" className="primary-small" onClick={() => onFinishSession(assignment.id)}>
                    Afslut øvepas
                  </button>
                </div>
              </div>
            ) : (
              <p className="task-desc portal-mt-7">Start et øvepas for at skrive, hvad der gik godt.</p>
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
