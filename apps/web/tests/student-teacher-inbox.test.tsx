import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import StudentTeacherInbox from "../components/student-teacher-inbox";
import {
  fetchFeedback,
  fetchMessageThreads,
  fetchStudentApprovedAnalyses,
  type Me,
} from "../lib/auth";
import { acknowledgeFeedback } from "../lib/teacher-inbox";

vi.mock("../lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/auth")>();
  return {
    ...actual,
    fetchMessageThreads: vi.fn(),
    fetchFeedback: vi.fn(),
    fetchStudentApprovedAnalyses: vi.fn(),
  };
});

vi.mock("../lib/teacher-inbox", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/teacher-inbox")>();
  return { ...actual, acknowledgeFeedback: vi.fn(), markAnalysisInterpretationRead: vi.fn() };
});

const me: Me = {
  user: { id: "student-1", displayName: "Alma", email: "alma@example.test", role: "STUDENT" },
  memberships: [],
  teacherOf: [],
  studentOf: [{ relationshipId: "relationship-1", teacher: { id: "teacher-1", displayName: "Maria" } }],
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("StudentTeacherInbox", () => {
  it("combines teacher content and marks feedback as read", async () => {
    vi.mocked(fetchMessageThreads).mockResolvedValue([{
      id: "thread-1",
      teacher: { id: "teacher-1", displayName: "Maria" },
      student: { id: "student-1", displayName: "Alma" },
      updatedAt: "2026-12-20T10:00:00.000Z",
      lastMessage: { id: "message-1", senderId: "teacher-1", body: "Husk at øve langsomt.", readAt: null, createdAt: "2026-12-20T10:00:00.000Z" },
      unreadCount: 1,
    }]);
    vi.mocked(fetchFeedback).mockResolvedValue([{
      id: "feedback-1",
      assignmentId: "assignment-1",
      content: "Godt arbejde med takten.",
      status: "SHARED",
      createdAt: "2026-12-20T09:00:00.000Z",
      assignment: { id: "assignment-1", title: "Menuet" },
    } as never]);
    vi.mocked(fetchStudentApprovedAnalyses).mockResolvedValue([]);
    vi.mocked(acknowledgeFeedback).mockResolvedValue(undefined);

    render(<StudentTeacherInbox me={me} />);
    expect(await screen.findByText("Husk at øve langsomt.")).toBeTruthy();
    expect(screen.getByText("Godt arbejde med takten.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Læs højt" }).length).toBeGreaterThan(0);

    const article = screen.getByText("Godt arbejde med takten.").closest("article")!;
    fireEvent.click(within(article).getByRole("button", { name: "Marker som læst" }));
    await waitFor(() => expect(acknowledgeFeedback).toHaveBeenCalledWith("feedback-1"));
  });
});
