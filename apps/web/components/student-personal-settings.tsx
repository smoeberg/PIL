"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "../lib/auth";

type PersonalGoal = {
  id: string;
  title: string;
  description: string | null;
  targetDate: string | null;
  status: "ACTIVE" | "COMPLETED";
  createdAt: string;
};

type WeekDay = "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY";
type PracticePreference = { minutesPerWeek: number; preferredDays: WeekDay[] };

const weekDays: { value: WeekDay; label: string }[] = [
  { value: "MONDAY", label: "Mandag" },
  { value: "TUESDAY", label: "Tirsdag" },
  { value: "WEDNESDAY", label: "Onsdag" },
  { value: "THURSDAY", label: "Torsdag" },
  { value: "FRIDAY", label: "Fredag" },
  { value: "SATURDAY", label: "Lørdag" },
  { value: "SUNDAY", label: "Søndag" },
];

const defaultPreference: PracticePreference = { minutesPerWeek: 20, preferredDays: [] };

function goalDate(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("da-DK");
}

export default function StudentPersonalSettings() {
  const [goals, setGoals] = useState<PersonalGoal[]>([]);
  const [preference, setPreference] = useState<PracticePreference>(defaultPreference);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [minutesPerWeek, setMinutesPerWeek] = useState(String(defaultPreference.minutesPerWeek));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [goalResult, preferenceResult] = await Promise.all([
        apiFetch<{ goals: PersonalGoal[] }>("/me/personal-goals"),
        apiFetch<{ preference: PracticePreference | null }>("/me/practice-preference"),
      ]);
      setGoals(goalResult.goals);
      setPreference(preferenceResult.preference ?? defaultPreference);
      setMinutesPerWeek(String((preferenceResult.preference ?? defaultPreference).minutesPerWeek));
    } catch {
      setError("Dine personlige indstillinger kunne ikke hentes. Prøv igen.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function addGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await apiFetch<{ goal: PersonalGoal }>("/me/personal-goals", {
        method: "POST",
        body: JSON.stringify({ title: title.trim(), description: description.trim() || null, targetDate: targetDate || null }),
      });
      setGoals((current) => [result.goal, ...current]);
      setTitle("");
      setDescription("");
      setTargetDate("");
      setNotice("Dit mål er gemt. Det ændrer ikke din lærers godkendte progression.");
    } catch {
      setError("Målet kunne ikke gemmes. Prøv igen.");
    } finally {
      setSaving(false);
    }
  }

  async function setGoalStatus(goal: PersonalGoal, status: "ACTIVE" | "COMPLETED") {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await apiFetch<{ goal: PersonalGoal }>(`/me/personal-goals/${encodeURIComponent(goal.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setGoals((current) => current.map((item) => item.id === goal.id ? result.goal : item));
      setNotice(status === "COMPLETED" ? "Målet er markeret som gennemført." : "Målet er åbnet igen.");
    } catch {
      setError("Målet kunne ikke opdateres. Prøv igen.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteGoal(goal: PersonalGoal) {
    if (!window.confirm(`Vil du slette målet “${goal.title}”?`)) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/me/personal-goals/${encodeURIComponent(goal.id)}`, { method: "DELETE" });
      setGoals((current) => current.filter((item) => item.id !== goal.id));
      setNotice("Målet er slettet.");
    } catch {
      setError("Målet kunne ikke slettes. Prøv igen.");
    } finally {
      setSaving(false);
    }
  }

  async function savePreference(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const minutes = Number(minutesPerWeek);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1000 || saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await apiFetch<{ preference: PracticePreference }>("/me/practice-preference", {
        method: "PUT",
        body: JSON.stringify({ minutesPerWeek: minutes, preferredDays: preference.preferredDays }),
      });
      setPreference(result.preference);
      setMinutesPerWeek(String(result.preference.minutesPerWeek));
      setNotice("Din øvepræference er gemt.");
    } catch {
      setError("Øvepræferencen kunne ikke gemmes. Prøv igen.");
    } finally {
      setSaving(false);
    }
  }

  async function resetPreference() {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch("/me/practice-preference", { method: "DELETE" });
      setPreference(defaultPreference);
      setMinutesPerWeek(String(defaultPreference.minutesPerWeek));
      setNotice("Din gemte øvepræference er nulstillet.");
    } catch {
      setError("Præferencen kunne ikke nulstilles. Prøv igen.");
    } finally {
      setSaving(false);
    }
  }

  function toggleDay(day: WeekDay) {
    setPreference((current) => ({
      ...current,
      preferredDays: current.preferredDays.includes(day)
        ? current.preferredDays.filter((item) => item !== day)
        : [...current.preferredDays, day],
    }));
  }

  return (
    <section className="panel personal-settings" aria-labelledby="personal-settings-title">
      <div className="panel-head">
        <div>
          <p className="section-kicker">DINE EGNE MÅL</p>
          <h2 className="panel-title" id="personal-settings-title">Mine mål og øvevaner</h2>
          <p className="panel-hint">Disse indstillinger er private og ændrer ikke din lærers godkendte progression.</p>
        </div>
        <span className="mini-tag">Kun dig</span>
      </div>
      {loading ? <p className="personal-settings-status" role="status">Henter dine mål og præferencer…</p> : (
        <div className="personal-settings-grid">
          <div>
            <h3>Tilføj et personligt mål</h3>
            <form className="personal-settings-form" onSubmit={(event) => void addGoal(event)}>
              <label htmlFor="personal-goal-title">Hvad vil du øve?</label>
              <input id="personal-goal-title" required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
              <label htmlFor="personal-goal-description">Beskrivelse (valgfri)</label>
              <textarea id="personal-goal-description" maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} />
              <label htmlFor="personal-goal-date">Måldato (valgfri)</label>
              <input id="personal-goal-date" type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} />
              <button className="primary-small" type="submit" disabled={saving || !title.trim()}>{saving ? "Gemmer…" : "Tilføj mål"}</button>
            </form>
            {goals.length === 0 ? <p className="personal-settings-empty">Du har ikke tilføjet et personligt mål endnu.</p> : (
              <div className="personal-goal-list">
                {goals.map((goal) => (
                  <article className="personal-goal-item" key={goal.id}>
                    <div>
                      <strong>{goal.title}</strong>
                      {goal.description && <p>{goal.description}</p>}
                      <small>{goal.status === "COMPLETED" ? "Gennemført" : "Aktiv"}{goal.targetDate ? ` · ${goalDate(goal.targetDate)}` : ""}</small>
                    </div>
                    <div className="personal-goal-actions">
                      <button type="button" disabled={saving} onClick={() => void setGoalStatus(goal, goal.status === "COMPLETED" ? "ACTIVE" : "COMPLETED")}>
                        {goal.status === "COMPLETED" ? "Åbn igen" : "Markér gennemført"}
                      </button>
                      <button type="button" disabled={saving} onClick={() => void deleteGoal(goal)}>Slet</button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
          <form className="personal-settings-form personal-preference-form" onSubmit={(event) => void savePreference(event)}>
            <h3>Mine øvevaner</h3>
            <label htmlFor="practice-minutes">Hvor mange minutter vil du øve om ugen?</label>
            <input id="practice-minutes" type="number" min={1} max={1000} required value={minutesPerWeek} onChange={(event) => setMinutesPerWeek(event.target.value)} />
            <fieldset>
              <legend>Foretrukne ugedage (valgfri)</legend>
              <div className="weekday-options">
                {weekDays.map((day) => (
                  <label key={day.value}>
                    <input type="checkbox" checked={preference.preferredDays.includes(day.value)} onChange={() => toggleDay(day.value)} />
                    <span>{day.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="head-actions">
              <button className="primary-small" type="submit" disabled={saving}>{saving ? "Gemmer…" : "Gem øvevaner"}</button>
              <button className="text-link" type="button" disabled={saving} onClick={() => void resetPreference()}>Nulstil præference</button>
            </div>
          </form>
        </div>
      )}
      {notice && <p className="personal-settings-status" role="status">{notice}</p>}
      {error && <p className="personal-settings-error" role="alert">{error} <button type="button" onClick={() => void load()}>Prøv igen</button></p>}
    </section>
  );
}
