import { apiFetch, type Feedback, type MessageThread, type StudentApprovedAnalysis } from "./auth";

export type TeacherInboxItem = {
  id: string;
  kind: "message" | "feedback" | "analysis";
  title: string;
  body: string;
  createdAt: string;
  unread: boolean;
  threadId?: string;
  feedbackId?: string;
  jobId?: string;
  interpretationId?: string;
};

export function buildTeacherInboxItems(input: {
  threads: MessageThread[];
  feedback: Feedback[];
  analyses: StudentApprovedAnalysis[];
}): TeacherInboxItem[] {
  const messages = input.threads.map((thread): TeacherInboxItem => ({
    id: `message:${thread.id}`,
    kind: "message",
    title: thread.teacher.displayName ?? "Din lærer",
    body: thread.lastMessage?.body ?? "Ingen beskeder endnu",
    createdAt: thread.lastMessage?.createdAt ?? thread.updatedAt,
    unread: thread.unreadCount > 0,
    threadId: thread.id,
  }));
  const feedback = input.feedback.map((item): TeacherInboxItem => ({
    id: `feedback:${item.id}`,
    kind: "feedback",
    title: `Feedback${item.assignment?.title ? ` · ${item.assignment.title}` : ""}`,
    body: item.content,
    createdAt: item.createdAt,
    unread: item.status === "SHARED",
    feedbackId: item.id,
  }));
  const analysis = input.analyses.flatMap((job): TeacherInboxItem[] => job.interpretations.map((interpretation) => ({
    id: `analysis:${interpretation.id}`,
    kind: "analysis" as const,
    title: `Analysefeedback${job.audioAsset.assignment?.title ? ` · ${job.audioAsset.assignment.title}` : ""}`,
    body: interpretation.content,
    createdAt: interpretation.createdAt,
    unread: interpretation.readAt === null,
    jobId: job.id,
    interpretationId: interpretation.id,
  })));
  return [...messages, ...feedback, ...analysis].sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt) || left.id.localeCompare(right.id));
}

export async function acknowledgeFeedback(feedbackId: string): Promise<void> {
  await apiFetch(`/feedback/${feedbackId}/acknowledge`, { method: "POST" });
}

export async function markAnalysisInterpretationRead(jobId: string, interpretationId: string): Promise<void> {
  await apiFetch(`/analysis-jobs/${jobId}/interpretations/${interpretationId}/read`, { method: "POST" });
}
