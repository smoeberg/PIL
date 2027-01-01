"use client";

import { apiBaseUrl } from "./api";
import type { ScoreStructure } from "../app/score-events";
import type { AnchorLike } from "../app/musical-anchors";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export type SessionUser = {
  id: string;
  displayName: string | null;
  email: string | null;
  role: "TEACHER" | "STUDENT" | "ORGANIZATION_ADMIN" | "PIL_ADMIN";
};

export type Me = {
  user: SessionUser;
  memberships: { organizationId: string; role: "TEACHER" | "STUDENT" | "ORGANIZATION_ADMIN" | "PIL_ADMIN"; active: boolean }[];
  teacherOf: { relationshipId: string; student: { id: string; displayName: string | null } }[];
  studentOf: { relationshipId: string; teacher: { id: string; displayName: string | null } }[];
};

/**
 * Resolve the authenticated user's first workspace from the authoritative
 * global role and active organization memberships.
 * Platform administration takes precedence over organization membership.
 */
export function destinationForMe(me: Me): string {
  if (me.user.role === "PIL_ADMIN") return "/admin";
  if (me.memberships.some((membership) => membership.active && membership.role === "ORGANIZATION_ADMIN")) {
    return "/organization-admin";
  }
  if (me.user.role === "TEACHER") return "/teacher";
  if (me.user.role === "STUDENT") return "/student";
  return "/";
}

export type Assignment = {
  id: string;
  title: string;
  instructions: string | null;
  dueAt?: string | null;
  relationship: { id: string };
  pieceVersion: { id: string; piece: { title: string; composer: string | null } };
  levelGoal: { id: string; code: string; title: string; area: { id: string; code: string; title: string } } | null;
  passages: { id: string; anchor: unknown; instruction: string | null }[];
  steps: { id: string; position: number; title: string; instruction: string | null; anchor: unknown }[];
};

export type Piece = {
  id: string;
  title: string;
  composer: string | null;
  versions: { id: string; version: number }[];
};

export type AreaProgress = {
  id: string;
  status: "NOT_STARTED" | "IN_PROGRESS" | "ACHIEVED";
  updatedAt: string;
  area: { id: string; code: string; title: string };
  goal: { id: string; code: string; title: string; description: string | null };
};

export type LevelWithAreas = {
  number: number;
  title: string;
  areas: { id: string; code: string; title: string; goals: { id: string; code: string; title: string; description: string | null }[] }[];
};

export type StudentProgressionEvent = {
  id: string;
  decision: "APPROVE_GOAL" | "SET_GOAL_STATUS" | "ADVANCE_LEVEL";
  approvedStatus: "NOT_STARTED" | "IN_PROGRESS" | "ACHIEVED" | null;
  createdAt: string;
  goal: { title: string; area: { title: string } } | null;
  fromLevel: { number: number; title: string } | null;
  toLevel: { number: number; title: string } | null;
};

export type StudentProgression = {
  id: string;
  currentLevelId: string;
  targetLevelId: string;
  currentLevel: { number: number; title: string };
  targetLevel: { number: number; title: string };
  areaProgress: AreaProgress[];
  history: StudentProgressionEvent[];
};

export type TeacherProgression = Omit<StudentProgression, "history"> & {
  currentLevel: LevelWithAreas;
  targetLevel: LevelWithAreas;
  history: StudentProgressionEvent[];
};

export type Note = {
  id: string;
  content: string;
  anchor: unknown;
  createdAt: string;
  updatedAt: string;
  assignment: { id: string; title: string } | null;
};

export type Feedback = {
  id: string;
  assignmentId: string;
  content: string;
  status: "DRAFT" | "SHARED" | "ACKNOWLEDGED";
  source: "TEACHER" | "AI_SUGGESTION";
  positionSec: number | null;
  anchor: AnchorLike | null;
  createdAt: string;
  assignment?: { id: string; title: string } | null;
  createdBy?: { id: string; displayName: string | null } | null;
  audioAsset: { id: string; format: string; durationSec: number | null } | null;
};

export type AudioAsset = {
  id: string;
  status: "DRAFT" | "UPLOADED";
  kind: "REFERENCE" | "STUDENT_RECORDING";
  uploaderId: string;
  assignmentId: string | null;
  pieceVersionId: string | null;
  anchor: unknown;
  format: string;
  durationSec: number | null;
  checksum: string | null;
  provenance: string | null;
  rightsStatus: "UNKNOWN" | "OWN_WORK" | "LICENSED" | "THIRD_PARTY";
  sharingScope: "PRIVATE" | "TEACHER" | "ASSIGNMENT";
  retentionUntil: string | null;
  createdAt: string;
  assignment: { id: string; title: string } | null;
  pieceVersion: { id: string; version: number; piece: { id: string; title: string } } | null;
};

export type TeacherAnalysisObservation = {
  id: string;
  kind: string;
  anchor: unknown;
  confidence: number | null;
  payload: unknown;
  createdAt: string;
};

export type TeacherAnalysisInterpretation = {
  id: string;
  suggestion: string;
  adjustedSuggestion: string | null;
  status: "SUGGESTED" | "ACCEPTED" | "ADJUSTED" | "REJECTED" | "REQUEST_MORE_EVIDENCE";
  confidence: number | null;
  modelVersion: string | null;
  promptVersion: string | null;
  createdAt: string;
  observations: TeacherAnalysisObservation[];
};

export type TeacherAnalysisJob = {
  id: string;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";
  phase: AnalysisJobPhase;
  engineName: string | null;
  engineVersion: string | null;
  createdAt: string;
  audioAsset: {
    id: string;
    kind: "STUDENT_RECORDING";
    assignmentId: string | null;
    format: string;
    durationSec: number | null;
    createdAt: string;
    assignment: {
      id: string;
      title: string;
      relationship: { student: { id: string; displayName: string | null } | null } | null;
    } | null;
  };
  observations: TeacherAnalysisObservation[];
  interpretations: TeacherAnalysisInterpretation[];
};

export type StudentApprovedAnalysis = {
  id: string;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";
  phase: AnalysisJobPhase;
  createdAt: string;
  audioAsset: {
    id: string;
    assignmentId: string | null;
    format: string;
    durationSec: number | null;
    createdAt: string;
    assignment: { id: string; title: string } | null;
  };
  interpretations: {
    id: string;
    content: string;
    status: "ACCEPTED" | "ADJUSTED";
    createdAt: string;
    readAt: string | null;
  }[];
};

export type Message = {id:string;senderId:string;body:string;readAt:string|null;createdAt:string};
export type MessageThread = {id:string;teacher:{id:string;displayName:string|null};student:{id:string;displayName:string|null};updatedAt:string;lastMessage:Message|null;unreadCount:number};

export type AnalysisJob = {
  id: string;
  audioAssetId: string;
  engineName: string | null;
  engineVersion: string | null;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";
  phase: AnalysisJobPhase;
  createdAt: string;
};


export type TeacherProgressReportRow = {
  student: { id: string; displayName: string | null; email: string | null };
  currentLevel: { number: number; title: string } | null;
  targetLevel: { number: number; title: string } | null;
  assignmentCount: number;
  practiceSessionCount: number;
  completedPracticeSessionCount: number;
  feedbackCount: number;
  lastPracticeAt: string | null;
};

export type AnalysisJobPhase =
  | "QUEUED"
  | "RUNNING"
  | "TRANSCRIBING"
  | "ALIGNING"
  | "ANALYZING"
  | "RETRYING"
  | "ABSTAINED"
  | "COMPLETED"
  | "FAILED";

export type AnalysisJobStatus = Pick<AnalysisJob, "id" | "audioAssetId" | "status" | "phase">;

export type ScoreCorrectionInput = {
  id: string;
  type: "correction";
  operation: "set_pitch";
  target: {
    type: "event";
    pieceVersionId: string;
    partId: string;
    measureId: string;
    staffId: string;
    voiceId: string;
    eventId: string;
  };
  pitch: { step: "A" | "B" | "C" | "D" | "E" | "F" | "G"; alter: number; octave: number };
};

export type ScoreLayerEntry = {
  id: string;
  type: "annotation" | "correction";
  anchor?: {
    type: "measure";
    pieceVersionId: string;
    partId: string;
    measureId: string;
  };
  target?: ScoreCorrectionInput["target"];
  operation?: string;
  pitch?: ScoreCorrectionInput["pitch"];
  kind?: string;
  text?: string;
};

export type ScoreLayerRevision = {
  id: string;
  revision: number;
  content: { schema: string; version: number; entries: ScoreLayerEntry[] };
  createdById: string;
  createdBy: { displayName: string | null };
  createdAt: string;
  parentRevisionId: string | null;
};

export type ScoreProposal = {
  id: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "EXPIRED";
  targetRevisionId: string;
  changes: { schema: string; version: number; targetEntryId: string; changes: ScoreCorrectionInput[] };
  reason: string | null;
  createdById: string;
  createdBy: { displayName: string | null };
  createdAt: string;
  decidedBy: { displayName: string | null } | null;
  decidedAt: string | null;
  acceptedRevisionId: string | null;
};

export type ScoreLayer = {
  id: string;
  kind: "TEACHER" | "STUDENT";
  basePieceVersionId: string;
  currentRevision: number;
  revisions: ScoreLayerRevision[];
  proposals: ScoreProposal[];
};

export type ScoreLayersResponse = {
  assignmentId: string;
  basePieceVersionId: string;
  layers: ScoreLayer[];
};

export type AudioAssetInput = {
  kind: "REFERENCE" | "STUDENT_RECORDING";
  assignmentId?: string;
  format: string;
  durationSec?: number;
  provenance?: string;
  rightsStatus?: AudioAsset["rightsStatus"];
  sharingScope: "PRIVATE" | "TEACHER" | "ASSIGNMENT";
};

export type TeacherDecisionInput = {
  decision: "APPROVE_GOAL" | "ADVANCE_LEVEL";
  goalId?: string;
  targetLevelId?: string;
  approvedStatus?: "NOT_STARTED" | "IN_PROGRESS" | "ACHIEVED";
  reason?: string;
};

// Sessionen lever som HttpOnly-cookie udstedt af API'et – aldrig i localStorage.

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function logout() {
  void fetch(`${apiBaseUrl}/auth/logout`, { method: "POST", credentials: "include" }).catch(() => undefined);
  if (typeof window !== "undefined") window.location.assign("/login");
}

async function apiFetchResponse(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("content-type")) headers.set("content-type", "application/json");

  const response = await fetch(`${apiBaseUrl}${path}`, { ...init, headers, credentials: "include" });
  if (!response.ok) {
    if (response.status === 401) {
      if (typeof window !== "undefined" && window.location.pathname !== "/login") {
        window.location.assign("/login?udloebet=1");
      }
    }
    throw new ApiError(response.status, `API-kald fejlede (${response.status}).`);
  }
  return response;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetchResponse(path, init);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function updateMyProfile(displayName: string): Promise<Pick<SessionUser, "id" | "displayName" | "email">> {
  const result = await apiFetch<{ user: Pick<SessionUser, "id" | "displayName" | "email"> }>("/me", {
    method: "PATCH",
    body: JSON.stringify({ displayName }),
  });
  return result.user;
}

// Følger x-next-cursor, indtil alle sider er hentet, så liste-endpoints
// altid returnerer det fulde resultat på trods af serverside paginering.
// Første side hentes uden query-parametre, så eksisterende API-mocks og
// klienter, der matcher den præcise URL, fortsætter med at virke.
export async function apiFetchAllPages<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null = null;
  for (;;) {
    const pagedPath = cursor ? `${path}${path.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(cursor)}` : path;
    const response = await apiFetchResponse(pagedPath);
    const page = (await response.json()) as T[];
    items.push(...page);
    const next = response.headers.get("x-next-cursor");
    if (!next || page.length === 0) return items;
    cursor = next;
  }
}

export async function devLogin(email: string) {
  const response = await fetch(`${apiBaseUrl}/auth/dev-login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email }),
  });
  if (!response.ok) {
    const serverMessage = await response.json().then((body) => (body as { error?: string }).error).catch(() => undefined);
    const message =
      response.status === 404 && serverMessage?.includes("disabled")
        ? "Dev-login er deaktiveret. Sæt DEV_LOGIN_ENABLED=\"true\" i .env og genstart API'et."
        : response.status === 404
          ? "Ingen bruger med den e-mail."
          : "Login fejlede.";
    throw new ApiError(response.status, message);
  }
}

export async function registerTeacher(email: string, displayName: string): Promise<string | null> {
  const response = await fetch(`${apiBaseUrl}/auth/register-teacher`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email, displayName }),
  });
  if (!response.ok) {
    let message = `Kunne ikke oprette lærerkontoen (${response.status}).`;
    try {
      const data = (await response.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      /* svaret var ikke JSON; brug standardbeskeden */
    }
    throw new ApiError(response.status, message);
  }
  const data = (await response.json()) as { devLink?: string };
  return data.devLink ?? null;
}

export async function requestMagicLink(email: string): Promise<string | null> {
  const response = await fetch(`${apiBaseUrl}/auth/magic-link`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email }),
  });
  if (!response.ok) {
    throw new ApiError(response.status, `Kunne ikke sende login-link (${response.status}).`);
  }
  const data = (await response.json()) as { devLink?: string };
  return data.devLink ?? null;
}

export async function verifyMagicLink(token: string): Promise<void> {
  const response = await fetch(`${apiBaseUrl}/auth/magic-link/verify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ token }),
  });
  if (!response.ok) {
    throw new ApiError(response.status, "Login-linket er ugyldigt eller udløbet.");
  }
}


export async function fetchTeacherProgressReport(query = ""): Promise<{ generatedAt: string; rows: TeacherProgressReportRow[] }> {
  return apiFetch<{ generatedAt: string; rows: TeacherProgressReportRow[] }>(`/teacher/reports/progress${query ? `?${query}` : ""}`);
}

export async function downloadTeacherProgressReport(query = ""): Promise<Blob> {
  const response = await fetch(`${apiBaseUrl}/teacher/reports/progress.csv${query ? `?${query}` : ""}`, { credentials: "include" });
  if (!response.ok) throw new ApiError(response.status, `Kunne ikke eksportere rapporten (${response.status}).`);
  return response.blob();
}

export async function fetchMessageThreads(): Promise<MessageThread[]> {
  return apiFetch<MessageThread[]>("/messages/threads");
}

export async function createMessageThread(participantId: string): Promise<Pick<MessageThread, "id">> {
  return apiFetch<Pick<MessageThread, "id">>("/messages/threads", {
    method: "POST",
    body: JSON.stringify({ participantId }),
  });
}

export async function fetchMessageThread(threadId: string): Promise<MessageThread & { messages: Message[] }> {
  return apiFetch<MessageThread & { messages: Message[] }>(`/messages/threads/${threadId}`);
}

export async function sendMessage(threadId: string, body: string): Promise<Message> {
  return apiFetch<Message>(`/messages/threads/${threadId}/messages`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
}

export async function markMessageThreadRead(threadId: string): Promise<void> {
  await apiFetch(`/messages/threads/${threadId}/read`, { method: "POST" });
}
export async function fetchStudentProgression(studentId: string): Promise<StudentProgression | null> {
  try {
    const response = await apiFetch<{ progression: StudentProgression }>(`/students/${studentId}/progression`);
    return response.progression;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function fetchTeacherProgression(studentId: string): Promise<TeacherProgression | null> {
  try {
    const response = await apiFetch<{ progression: TeacherProgression }>(
      `/teacher/students/${studentId}/progression`,
    );
    return response.progression;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function postTeacherDecision(studentId: string, input: TeacherDecisionInput): Promise<void> {
  await apiFetch(`/teacher/students/${studentId}/progression-decisions`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fetchNotes(): Promise<Note[]> {
  return apiFetch<Note[]>("/notes");
}

export type PracticeSession = {
  id: string;
  assignmentId: string;
  studentId: string;
  startedAt: string;
  endedAt: string | null;
  reflection: string | null;
  reflectionShared: boolean;
  progress: { stepId: string; completed: boolean }[];
  assignment: { steps: { id: string; position: number; title: string; instruction: string | null }[] };
};

export async function fetchPracticeSessions(): Promise<PracticeSession[]> {
  return apiFetchAllPages<PracticeSession>("/practice-sessions");
}

export type Relationship = {
  id: string;
  status: "PENDING" | "ACTIVE" | "ENDED" | "REVOKED" | "DECLINED";
  startsAt: string | null;
  endsAt: string | null;
  invitationEmailStatus: "NOT_SENT" | "QUEUED" | "SENT" | "FAILED";
  invitationEmailAttempts: number;
  invitationEmailLastError: string | null;
  invitationEmailSentAt: string | null;
  createdAt: string;
  teacher: { id: string; displayName: string | null; email: string | null };
  student: { id: string; displayName: string | null; email: string | null };
};

export async function fetchRelationships(): Promise<Relationship[]> {
  return apiFetch<Relationship[]>("/relationships");
}

export async function postRelationshipInvitation(input: { studentEmail: string; studentName?: string }): Promise<Relationship> {
  return apiFetch<Relationship>("/relationships", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function resendRelationshipInvitation(relationshipId: string): Promise<Relationship> {
  return apiFetch<Relationship>(`/relationships/${relationshipId}/resend-invitation`, { method: "POST" });
}

export async function acceptRelationship(relationshipId: string): Promise<Relationship> {
  return apiFetch<Relationship>(`/relationships/${relationshipId}/accept`, { method: "POST" });
}

export async function declineRelationship(relationshipId: string): Promise<Relationship> {
  return apiFetch<Relationship>(`/relationships/${relationshipId}/decline`, { method: "POST" });
}

export async function endRelationship(relationshipId: string): Promise<Relationship> {
  return apiFetch<Relationship>(`/relationships/${relationshipId}/end`, { method: "POST" });
}

export type AccessGrant = {
  id: string;
  status: "PENDING" | "GRANTED" | "REVOKED";
  createdAt: string;
  updatedAt: string;
  student: { id: string; displayName: string | null; email: string | null };
  teacher: { id: string; displayName: string | null; email: string | null };
};

export async function fetchAccessGrants(): Promise<AccessGrant[]> {
  return apiFetch<AccessGrant[]>("/access-grants");
}

export async function approveAccessGrant(id: string): Promise<AccessGrant> {
  return apiFetch<AccessGrant>(`/access-grants/${id}/approve`, { method: "POST" });
}

export async function revokeAccessGrant(id: string): Promise<AccessGrant> {
  return apiFetch<AccessGrant>(`/access-grants/${id}/revoke`, { method: "POST" });
}

export async function startPracticeSession(assignmentId: string): Promise<PracticeSession> {
  return apiFetch<PracticeSession>("/practice-sessions", {
    method: "POST",
    body: JSON.stringify({ assignmentId }),
  });
}

export async function setStepProgress(sessionId: string, stepId: string, completed: boolean): Promise<void> {
  await apiFetch(`/practice-sessions/${sessionId}/progress`, {
    method: "PUT",
    body: JSON.stringify({ stepId, completed }),
  });
}

export async function updateSessionReflection(sessionId: string, reflection: string): Promise<void> {
  await apiFetch(`/practice-sessions/${sessionId}`, {
    method: "PATCH",
    body: JSON.stringify({ reflection }),
  });
}

export async function updateSessionReflectionSharing(sessionId: string, reflectionShared: boolean): Promise<void> {
  await apiFetch(`/practice-sessions/${sessionId}`, {
    method: "PATCH",
    body: JSON.stringify({ reflectionShared }),
  });
}

export async function endPracticeSession(sessionId: string, endedAt = new Date().toISOString()): Promise<void> {
  await apiFetch(`/practice-sessions/${sessionId}`, {
    method: "PATCH",
    body: JSON.stringify({ endedAt }),
  });
}

export async function postNote(content: string, assignmentId?: string): Promise<Note> {
  return apiFetch<Note>("/notes", {
    method: "POST",
    body: JSON.stringify(assignmentId ? { content, assignmentId } : { content }),
  });
}

export async function fetchFeedback(): Promise<Feedback[]> {
  return apiFetch<Feedback[]>("/feedback");
}

export async function patchAssignment(
  assignmentId: string,
  input: { title?: string; instructions?: string | null; dueAt?: string | null; levelGoalId?: string | null },
): Promise<Assignment> {
  return apiFetch<Assignment>(`/assignments/${assignmentId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function deleteAssignment(assignmentId: string): Promise<void> {
  await apiFetch(`/assignments/${assignmentId}`, { method: "DELETE" });
}

export async function patchFeedback(feedbackId: string, input: { content?: string; status?: "DRAFT" | "SHARED" }): Promise<Feedback> {
  return apiFetch<Feedback>(`/feedback/${feedbackId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function patchNote(noteId: string, input: { content: string }): Promise<Note> {
  return apiFetch<Note>(`/notes/${noteId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function deleteNote(noteId: string): Promise<void> {
  await apiFetch(`/notes/${noteId}`, { method: "DELETE" });
}

export async function postPiece(input: { title: string; composer?: string }): Promise<Piece> {
  return apiFetch<Piece>("/pieces", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export type PieceScoreUpload = {
  sourceKind: "MUSICXML" | "MXL";
  parts: number;
  measures: number;
};

export async function uploadPieceScore(pieceVersionId: string, file: Blob): Promise<PieceScoreUpload> {
  const headers = new Headers();
  headers.set("content-type", "application/octet-stream");
  const response = await fetch(`${apiBaseUrl}/piece-versions/${pieceVersionId}/score`, {
    method: "POST",
    headers,
    credentials: "include",
    body: file,
  });
  if (!response.ok) {
    let message = `Node-upload fejlede (${response.status}).`;
    try {
      const data = (await response.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      /* svaret var ikke JSON; brug standardbeskeden */
    }
    throw new ApiError(response.status, message);
  }
  return (await response.json()) as PieceScoreUpload;
}

export async function postFeedback(
  assignmentId: string,
  content: string,
  input?: { audioAssetId?: string; positionSec?: number; anchor?: unknown },
): Promise<Feedback> {
  return apiFetch<Feedback>(`/assignments/${assignmentId}/feedback`, {
    method: "POST",
    body: JSON.stringify({ content, ...input }),
  });
}

export async function fetchStudentApprovedAnalyses(): Promise<StudentApprovedAnalysis[]> {
  return apiFetchAllPages<StudentApprovedAnalysis>("/student/analysis-jobs");
}

export async function fetchStudentAnalysisJobStatuses(): Promise<AnalysisJobStatus[]> {
  const jobs = await fetchStudentApprovedAnalyses();
  return jobs.map((job) => ({ id: job.id, audioAssetId: job.audioAsset.id, status: job.status, phase: job.phase }));
}

export async function fetchTeacherAnalysisJobs(): Promise<TeacherAnalysisJob[]> {
  return apiFetchAllPages<TeacherAnalysisJob>("/teacher/analysis-jobs");
}

export async function fetchScoreLayers(assignmentId: string): Promise<ScoreLayersResponse> {
  return apiFetch<ScoreLayersResponse>(`/assignments/${assignmentId}/score-layers`);
}

export async function postScoreLayerRevision(
  assignmentId: string,
  kind: "teacher" | "student",
  expectedRevision: number,
  content: { schema: "pil.score-layer-content"; version: 1; entries: ScoreLayerEntry[] },
): Promise<ScoreLayerRevision> {
  return apiFetch<ScoreLayerRevision>(`/assignments/${assignmentId}/score-layers/${kind}/revisions`, {
    method: "POST",
    body: JSON.stringify({ expectedRevision, content }),
  });
}

export async function postScoreLayerProposal(
  assignmentId: string,
  expectedRevision: number,
  proposal: {
    schema: "pil.score-layer-proposal";
    version: 1;
    targetEntryId: string;
    changes: ScoreCorrectionInput[];
  },
  reason?: string,
): Promise<ScoreProposal> {
  return apiFetch<ScoreProposal>(`/assignments/${assignmentId}/score-layers/student/proposals`, {
    method: "POST",
    body: JSON.stringify({ expectedRevision, proposal, ...(reason ? { reason } : {}) }),
  });
}

export async function decideScoreLayerProposal(
  assignmentId: string,
  proposalId: string,
  decision: "accept" | "reject",
): Promise<{ proposal: ScoreProposal; revision: ScoreLayerRevision | null }> {
  return apiFetch(`/assignments/${assignmentId}/score-layers/student/proposals/${proposalId}/decision`, {
    method: "POST",
    body: JSON.stringify({ decision }),
  });
}

export async function decideTeacherInterpretation(
  jobId: string,
  interpretationId: string,
  input: { status: "ACCEPTED" | "ADJUSTED" | "REJECTED" | "REQUEST_MORE_EVIDENCE"; adjustedText?: string },
): Promise<void> {
  await apiFetch(`/analysis-jobs/${jobId}/interpretations/${interpretationId}/decision`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fetchAudioAssets(): Promise<AudioAsset[]> {
  return apiFetchAllPages<AudioAsset>("/audio-assets");
}

export async function postAudioAsset(input: AudioAssetInput): Promise<AudioAsset> {
  return apiFetch<AudioAsset>("/audio-assets", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function patchAudioAssetSharing(
  assetId: string,
  sharingScope: AudioAsset["sharingScope"],
): Promise<AudioAsset> {
  return apiFetch<AudioAsset>(`/audio-assets/${assetId}`, {
    method: "PATCH",
    body: JSON.stringify({ sharingScope }),
  });
}

export async function deleteAudioAsset(assetId: string): Promise<void> {
  await apiFetch(`/audio-assets/${assetId}`, { method: "DELETE" });
}

export async function postAnalysisJob(
  audioAssetId: string,
  input: { engineName?: string; engineVersion?: string } = {},
): Promise<AnalysisJob> {
  return apiFetch<AnalysisJob>(`/audio-assets/${audioAssetId}/analysis-jobs`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export type AudioFileUploadResult = {
  id: string;
  checksum: string;
  byteSize: number;
};

export async function uploadAudioAssetFile(assetId: string, file: Blob): Promise<AudioFileUploadResult> {
  const headers = new Headers();
  headers.set("content-type", "application/octet-stream");
  const response = await fetch(`${apiBaseUrl}/audio-assets/${assetId}/file`, {
    method: "POST",
    headers,
    credentials: "include",
    body: file,
  });
  if (!response.ok) {
    throw new ApiError(response.status, `Fil-upload fejlede (${response.status}).`);
  }
  return (await response.json()) as AudioFileUploadResult;
}

export async function fetchAudioAssetFile(assetId: string): Promise<Blob> {
  const response = await fetch(`${apiBaseUrl}/audio-assets/${assetId}/file`, { credentials: "include" });
  if (!response.ok) {
    throw new ApiError(response.status, `Kunne ikke hente lydfilen (${response.status}).`);
  }
  return response.blob();
}

export async function probeAudioDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(audio.duration) && audio.duration > 0 ? Math.round(audio.duration) : undefined);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(undefined);
    };
    audio.src = url;
  });
}

export function useRoleGate(allowed: "teacher" | "student") {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Me>("/me")
      .then((data) => {
        if (cancelled) return;
        // Rollen adskilles fra undervisningsrelationen: en underviser er
        // underviser, også uden aktuelle elever (ADR 0007).
        // Tillad kun den præcise rolle til den tilsvarende portal.
        const expectedRole = allowed === "teacher" ? "TEACHER" : "STUDENT";
        if (data.user.role !== expectedRole) {
          router.replace(destinationForMe(data));
          return;
        }
        setMe(data);
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) router.replace("/login");
      });
    return () => {
      cancelled = true;
    };
  }, [allowed, router]);

  return { me, ready };
}

export async function fetchScore(pieceVersionId: string): Promise<Blob> {
  const response = await fetch(`${apiBaseUrl}/piece-versions/${pieceVersionId}/score`, { credentials: "include" });
  if (!response.ok) {
    throw new ApiError(response.status, `Kunne ikke hente noderne (${response.status}).`);
  }
  return response.blob();
}

/**
 * Henter nodeversionens normaliserede struktur med score-events (#72).
 * 404 (aldre nodeversioner uden persistet struktur) giver null, så
 * visningen kan falde tilbage til nodebilledets grafiske model.
 */
export async function fetchScoreStructure(pieceVersionId: string): Promise<ScoreStructure | null> {
  const response = await fetch(`${apiBaseUrl}/piece-versions/${pieceVersionId}/structure`, { credentials: "include" });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new ApiError(response.status, `Kunne ikke hente nodestrukturen (${response.status}).`);
  }
  return (await response.json()) as ScoreStructure;
}
