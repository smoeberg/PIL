"use client";

import { useEffect, useState } from "react";
import { apiBaseUrl, fetchLevels, type PianoLevelSummary } from "../lib/api";

export default function LevelsOverview() {
  const [levels, setLevels] = useState<PianoLevelSummary[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    fetchLevels()
      .then((result) => {
        if (active) setLevels(result);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (failed) {
    return (
      <p className="task-desc">
        Kunne ikke hente niveauerne fra API&rsquo;et p&aring; {apiBaseUrl}. Start API&rsquo;et med
        <code> pnpm dev:api</code> og genindl&aelig;s siden.
      </p>
    );
  }
  if (!levels) {
    return <p className="task-desc">Henter niveauer fra API&rsquo;et...</p>;
  }
  return (
    <div className="goal-list">
      {levels.map((level) => (
        <div className="goal-item" key={level.number}>
          <span>{level.number}. {level.title}</span>
          <span>{level.focusAreas.length} omr&aring;der</span>
        </div>
      ))}
    </div>
  );
}
