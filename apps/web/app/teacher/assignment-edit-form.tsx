"use client";

import { useState } from "react";
import { patchAssignment, type Assignment } from "../../lib/auth";
import { buildAssignmentPatch, toDatetimeLocal, type AssignmentEditDraft } from "./assignment-edit";

type GoalOption = { id: string; title: string; areaTitle: string };

export default function AssignmentEditForm({ assignment, goalOptions, onSaved, onCancel }: {
  assignment: Assignment;
  goalOptions: GoalOption[];
  onSaved: (updated: Assignment) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<AssignmentEditDraft>({
    title: assignment.title,
    instructions: assignment.instructions ?? "",
    dueAt: assignment.dueAt ? toDatetimeLocal(assignment.dueAt) : "",
    levelGoalId: assignment.levelGoal?.id ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  async function save() {
    if (!draft.title.trim() || saving) return;
    setSaving(true);
    setSaveError(false);
    try {
      const updated = await patchAssignment(assignment.id, buildAssignmentPatch(draft));
      onSaved(updated);
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="composer-form" style={{ display: "grid", gap: 10, flex: 1 }}>
      <label className="task-desc">Titel
        <input aria-label="Lektietitel" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} required />
      </label>
      <label className="task-desc">Instruktioner
        <textarea aria-label="Lektieinstruktioner" value={draft.instructions} onChange={(event) => setDraft({ ...draft, instructions: event.target.value })} />
      </label>
      <label className="task-desc">Frist
        <input aria-label="Lektiefrist" type="datetime-local" value={draft.dueAt} onChange={(event) => setDraft({ ...draft, dueAt: event.target.value })} />
      </label>
      <label className="task-desc">Læringsmål
        <select aria-label="Lektielæringsmål" value={draft.levelGoalId} onChange={(event) => setDraft({ ...draft, levelGoalId: event.target.value })}>
          <option value="">Ingen</option>
          {goalOptions.map((goal) => <option key={goal.id} value={goal.id}>{goal.areaTitle} · {goal.title}</option>)}
        </select>
      </label>
      <div style={{ display: "flex", gap: 8 }}>
        <button className="text-link" type="button" disabled={!draft.title.trim() || saving} onClick={() => void save()}>{saving ? "Gemmer…" : "Gem"}</button>
        <button className="text-link" type="button" onClick={onCancel}>Annuller</button>
      </div>
      {saveError && <p className="task-desc" role="alert">Kunne ikke opdatere lektien.</p>}
    </div>
  );
}
