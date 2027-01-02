import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import StudentAudioLibrary from "../app/student/student-audio-library";
import type { AudioAsset } from "../lib/auth";

function asset(overrides: Partial<AudioAsset> = {}): AudioAsset {
  return {
    id: "asset-1",
    status: "UPLOADED",
    kind: "STUDENT_RECORDING",
    uploaderId: "student-1",
    assignmentId: "assignment-1",
    pieceVersionId: null,
    anchor: null,
    format: "audio/webm",
    durationSec: 65,
    checksum: "checksum-1",
    provenance: null,
    rightsStatus: "OWN_WORK",
    sharingScope: "PRIVATE",
    retentionUntil: "2027-03-14T09:00:00.000Z",
    createdAt: "2026-12-20T09:00:00.000Z",
    assignment: { id: "assignment-1", title: "Skalaøvelse" },
    pieceVersion: null,
    ...overrides,
  };
}

function renderLibrary(overrides: Partial<Parameters<typeof StudentAudioLibrary>[0]> = {}) {
  const props: Parameters<typeof StudentAudioLibrary>[0] = {
    assets: [asset()],
    currentUserId: "student-1",
    analysisJobs: [],
    analysisJobsError: false,
    playingId: null,
    canShare: true,
    onPlay: vi.fn(),
    onStartAnalysis: vi.fn(),
    onUpdateSharing: vi.fn(async (_asset, scope) => asset({ sharingScope: scope })),
    onDelete: vi.fn(async () => undefined),
    ...overrides,
  };
  render(<StudentAudioLibrary {...props} />);
  return props;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("StudentAudioLibrary", () => {
  it("filtrerer og sorterer egne optagelser med almindeligt dansk metadata", () => {
    const older = asset({ id: "asset-old", createdAt: "2026-01-01T00:00:00.000Z", durationSec: 30, retentionUntil: null });
    const newer = asset({ id: "asset-new", createdAt: "2026-12-01T00:00:00.000Z", durationSec: 120, assignment: { id: "assignment-2", title: "Etude" }, assignmentId: "assignment-2" });
    const reference = asset({ id: "reference", kind: "REFERENCE", uploaderId: "teacher-1" });
    const otherStudent = asset({ id: "other", uploaderId: "student-2" });
    renderLibrary({ assets: [older, reference, newer, otherStudent] });

    expect(screen.queryByText("Reference fra læreren")).toBeNull();
    expect(screen.getAllByText(/Min optagelse/)).toHaveLength(2);
    expect(screen.getAllByText("2:00")).toHaveLength(1);
    expect(screen.getAllByText("0:30")).toHaveLength(1);
    expect(screen.queryByText(/retention|slettes automatisk|slette dato/i)).toBeNull();
    expect(screen.queryByText(/audio\/webm/i)).toBeNull();

    const list = screen.getAllByRole("article");
    expect(list[0].getAttribute("data-asset-id")).toBe("asset-new");
    fireEvent.change(screen.getByLabelText("Sortere optagelser"), { target: { value: "oldest" } });
    expect(screen.getAllByRole("article")[0].getAttribute("data-asset-id")).toBe("asset-old");
    fireEvent.change(screen.getByLabelText("Sortere optagelser"), { target: { value: "duration" } });
    expect(screen.getAllByRole("article")[0].getAttribute("data-asset-id")).toBe("asset-new");
    fireEvent.change(screen.getByLabelText("Filtrere efter lektie"), { target: { value: "assignment-2" } });
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getAllByRole("article")[0].getAttribute("data-asset-id")).toBe("asset-new");
    fireEvent.change(screen.getByLabelText("Filtrere efter deling"), { target: { value: "TEACHER" } });
    expect(screen.getByText("Ingen optagelser matcher dine filtre.")).toBeTruthy();
  });

  it("kræver bekræftelse før deling ændres eller tilbagekaldes", async () => {
    const props = renderLibrary();
    const select = screen.getByLabelText("Deling for Skalaøvelse");
    fireEvent.change(select, { target: { value: "TEACHER" } });
    expect(screen.getByText("Vil du ændre delingen til “Delt med lærer”?")).toBeTruthy();
    expect(props.onUpdateSharing).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Annullér" }));
    expect(props.onUpdateSharing).not.toHaveBeenCalled();

    fireEvent.change(select, { target: { value: "TEACHER" } });
    fireEvent.click(screen.getByRole("button", { name: "Bekræft delingsændring" }));
    await waitFor(() => expect(props.onUpdateSharing).toHaveBeenCalledWith(expect.objectContaining({ id: "asset-1" }), "TEACHER"));

    const shared = asset({ sharingScope: "TEACHER" });
    cleanup();
    const sharedProps = renderLibrary({ assets: [shared], canShare: false });
    fireEvent.change(screen.getByLabelText("Deling for Skalaøvelse"), { target: { value: "PRIVATE" } });
    expect(screen.getByText(/Vil du tilbagekalde delingen/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ja, tilbagekald deling" }));
    await waitFor(() => expect(sharedProps.onUpdateSharing).toHaveBeenCalledWith(expect.objectContaining({ id: "asset-1" }), "PRIVATE"));
  });

  it("sletter kun efter bekræftelse og viser en genindlæsbar fejl", async () => {
    const props = renderLibrary();
    fireEvent.click(screen.getByRole("button", { name: "Slet optagelse" }));
    expect(screen.getByText(/Optagelsen og gennemgangen slettes/)).toBeTruthy();
    expect(props.onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Annullér" }));
    expect(props.onDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Slet optagelse" }));
    fireEvent.click(screen.getByRole("button", { name: "Ja, slet optagelse" }));
    await waitFor(() => expect(props.onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: "asset-1" })));

    cleanup();
    const failing = renderLibrary({ onDelete: vi.fn(async () => { throw new Error("network"); }) });
    fireEvent.click(screen.getByRole("button", { name: "Slet optagelse" }));
    fireEvent.click(screen.getByRole("button", { name: "Ja, slet optagelse" }));
    expect(await screen.findByText("Optagelsen kunne ikke slettes. Prøv igen.")).toBeTruthy();
    expect(failing.onDelete).toHaveBeenCalledTimes(1);
  });

  it("viser upload readiness og blokerer analyse for kladder", () => {
    const draft = asset({ status: "DRAFT" });
    const props = renderLibrary({ assets: [draft], analysisJobs: [] });
    expect(screen.getByText("Filen mangler")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send til gennemgang ↗" })).toBeNull();
    expect(props.onStartAnalysis).not.toHaveBeenCalled();
  });

  it("viser analysestatus og starter analyse uden at eksponere rå data", () => {
    renderLibrary({ analysisJobs: [{ id: "job-1", audioAssetId: "asset-1", status: "COMPLETED", phase: "COMPLETED" }] });
    expect(screen.getByText("Færdig")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send til gennemgang ↗" })).toBeNull();
    expect(screen.queryByText(/observations|payload|confidence/i)).toBeNull();
  });
});

