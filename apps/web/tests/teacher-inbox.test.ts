import { describe, expect, it } from "vitest";
import { buildTeacherInboxItems } from "../lib/teacher-inbox";
import type { Feedback, MessageThread, StudentApprovedAnalysis } from "../lib/auth";

const threads = [{
  id: "thread-1",
  teacher: { id: "teacher-1", displayName: "Maria" },
  student: { id: "student-1", displayName: "Alma" },
  updatedAt: "2026-12-20T10:00:00.000Z",
  lastMessage: { id: "message-1", senderId: "teacher-1", body: "Husk at øve langsomt.", readAt: null, createdAt: "2026-12-20T10:00:00.000Z" },
  unreadCount: 1,
}] as MessageThread[];

const feedback = [{
  id: "feedback-1",
  assignmentId: "assignment-1",
  content: "Godt arbejde med takten.",
  status: "SHARED",
  createdAt: "2026-12-20T09:00:00.000Z",
  assignment: { id: "assignment-1", title: "Menuet" },
}] as Feedback[];

const analyses = [{
  id: "job-1",
  status: "COMPLETED",
  phase: "COMPLETED",
  createdAt: "2026-12-20T08:00:00.000Z",
  audioAsset: {
    id: "audio-1",
    assignmentId: "assignment-1",
    format: "audio/webm",
    durationSec: 30,
    createdAt: "2026-12-20T07:00:00.000Z",
    assignment: { id: "assignment-1", title: "Menuet" },
  },
  interpretations: [{
    id: "interpretation-1",
    content: "Prøv again langsomt.",
    status: "ACCEPTED",
    createdAt: "2026-12-20T08:00:00.000Z",
    readAt: null,
  }],
}] as StudentApprovedAnalysis[];

describe("buildTeacherInboxItems", () => {
  it("combines messages, feedback and analysis with persistent unread state", () => {
    const items = buildTeacherInboxItems({ threads, feedback, analyses });
    expect(items.map((item) => item.kind)).toEqual(["message", "feedback", "analysis"]);
    expect(items.every((item) => item.unread)).toBe(true);
    expect(items[0].body).toBe("Husk at øve langsomt.");
    expect(items[1].feedbackId).toBe("feedback-1");
    expect(items[2].jobId).toBe("job-1");
  });

  it("does not mark acknowledged feedback or read analysis as unread", () => {
    const items = buildTeacherInboxItems({
      threads: [{ ...threads[0], unreadCount: 0 }],
      feedback: [{ ...feedback[0], status: "ACKNOWLEDGED" }],
      analyses: [{ ...analyses[0], interpretations: [{ ...analyses[0].interpretations[0], readAt: "2026-12-20T09:00:00.000Z" }] }],
    });
    expect(items.every((item) => !item.unread)).toBe(true);
  });
});
