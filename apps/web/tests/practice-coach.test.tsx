import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PracticeCoach, { type PracticeCoachProps } from "../app/student/practice-coach";
import type { Assignment, AudioAsset, PracticeSession } from "../lib/auth";

const assignment: Assignment = {
  id: "assignment-1",
  title: "Menuet – højre hånd",
  instructions: "Øv den første passage langsomt.",
  relationship: { id: "relationship-1" },
  pieceVersion: { id: "piece-1", piece: { title: "Menuet", composer: null } },
  levelGoal: null,
  passages: [],
  steps: [
    { id: "step-1", position: 1, title: "Lyt til reference", instruction: "Hør passagen én gang.", anchor: null },
    { id: "step-2", position: 2, title: "Spil langsomt", instruction: "Brug metronomen.", anchor: null },
  ],
};

const reference: AudioAsset = {
  id: "reference-1",
  status: "UPLOADED",
  kind: "REFERENCE",
  uploaderId: "teacher-1",
  assignmentId: assignment.id,
  pieceVersionId: assignment.pieceVersion.id,
  anchor: null,
  format: "audio/mp4",
  durationSec: 42,
  checksum: "stored-file",
  provenance: null,
  rightsStatus: "OWN_WORK",
  sharingScope: "ASSIGNMENT",
  retentionUntil: null,
  createdAt: "2026-12-15T00:00:00.000Z",
  assignment: { id: assignment.id, title: assignment.title },
  pieceVersion: null,
};

const session: PracticeSession = {
  id: "session-1",
  assignmentId: assignment.id,
  studentId: "student-1",
  startedAt: "2026-12-20T10:00:00.000Z",
  endedAt: null,
  reflection: null,
  reflectionShared: false,
  progress: [{ stepId: "step-1", completed: true }],
  assignment: {
    steps: assignment.steps.map(({ id, position, title, instruction }) => ({ id, position, title, instruction })),
  },
};

function props(overrides: Partial<PracticeCoachProps> = {}): PracticeCoachProps {
  return {
    assignments: [assignment],
    sessions: [],
    audioAssets: [reference],
    playingId: null,
    reflectionDrafts: {},
    onPlayAsset: vi.fn(),
    onShowScore: vi.fn(),
    onRecord: vi.fn(),
    onStartSession: vi.fn(),
    onToggleStep: vi.fn(),
    onSaveReflection: vi.fn(),
    onFinishSession: vi.fn(),
    onReflectionChange: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PracticeCoach", () => {
  it("guides the student through reference, score, session and recording without inventing an assessment", () => {
    const properties = props();
    render(<PracticeCoach {...properties} />);

    expect(screen.getByRole("heading", { name: "Dit guidede øvepas" })).toBeTruthy();
    expect(screen.getByText(/PIL kan ikke altid vide/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Hør eksempeloptagelse/ }));
    expect(properties.onPlayAsset).toHaveBeenCalledWith(reference);

    fireEvent.click(screen.getByRole("button", { name: /Åbn noder og tastatur/ }));
    expect(properties.onShowScore).toHaveBeenCalledWith(assignment.id);

    fireEvent.click(screen.getByRole("button", { name: "Start øvepas" }));
    expect(properties.onStartSession).toHaveBeenCalledWith(assignment.id);

    fireEvent.click(screen.getByRole("button", { name: /Optag mit spil/ }));
    expect(properties.onRecord).toHaveBeenCalledWith(assignment.id);
  });

  it("uses the active session for step progress, reflection and completion", () => {
    const properties = props({
      sessions: [session],
      reflectionDrafts: { [assignment.id]: "Det gik bedre med metronomen." },
    });
    render(<PracticeCoach {...properties} />);

    expect(screen.getByText("Øvepas i gang · 1/2 trin")).toBeTruthy();
    expect(screen.getByText("Næste trin: 2. Spil langsomt")).toBeTruthy();

    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes[0]).toHaveProperty("checked", true);
    fireEvent.click(checkboxes[1]);
    expect(properties.onToggleStep).toHaveBeenCalledWith(assignment.id, "step-2", true);

    fireEvent.change(screen.getByRole("textbox", { name: "Din tekst til øvepasset" }), {
      target: { value: "Prøv igen langsomt." },
    });
    expect(properties.onReflectionChange).toHaveBeenCalledWith(assignment.id, "Prøv igen langsomt.");

    fireEvent.click(screen.getByRole("button", { name: "Gem din tekst" }));
    expect(properties.onSaveReflection).toHaveBeenCalledWith(assignment.id);

    fireEvent.click(screen.getByRole("button", { name: "Afslut øvepas" }));
    expect(properties.onFinishSession).toHaveBeenCalledWith(assignment.id);
  });

  it("lets the student choose another assignment and explains missing reference audio", () => {
    const otherAssignment: Assignment = {
      ...assignment,
      id: "assignment-2",
      title: "Skala – C-dur",
      pieceVersion: { id: "piece-2", piece: { title: "Skala", composer: null } },
    };
    const properties = props({ assignments: [assignment, otherAssignment], audioAssets: [] });
    render(<PracticeCoach {...properties} />);

    expect(screen.getByText("Din lærer har ikke delt en eksempeloptagelse til denne lektie endnu.")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Vælg lektie til øvecoach" }), {
      target: { value: otherAssignment.id },
    });
    expect(screen.getByRole("heading", { name: otherAssignment.title })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start øvepas" }));
    expect(properties.onStartSession).toHaveBeenCalledWith(otherAssignment.id);
  });
});
