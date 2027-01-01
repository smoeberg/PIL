import { apiBaseUrl } from "./api";
import { apiFetch, ApiError } from "./auth";

export const childPictureOptions = [
  { id: "tree", label: "Træ", icon: "🌳" },
  { id: "car", label: "Bil", icon: "🚗" },
  { id: "house", label: "Hus", icon: "🏠" },
  { id: "cat", label: "Kat", icon: "🐱" },
  { id: "flower", label: "Blomst", icon: "🌸" },
  { id: "star", label: "Stjerne", icon: "⭐" },
  { id: "fish", label: "Fisk", icon: "🐟" },
  { id: "guitar", label: "Guitar", icon: "🎸" },
  { id: "sun", label: "Sol", icon: "☀️" },
] as const;

export type ChildPictureId = (typeof childPictureOptions)[number]["id"];
export type ChildPictureLoginStatus = { enabled: boolean; configured: boolean; updatedAt: string | null };

export async function loginWithChildPicture(email: string, sequence: ChildPictureId[]): Promise<void> {
  const response = await fetch(`${apiBaseUrl}/auth/child-picture-login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email: email.trim().toLowerCase(), sequence }),
  });
  if (response.ok) return;
  const body = await response.json().then((value) => value as { error?: string }).catch(() => null);
  throw new ApiError(response.status, body?.error ?? "Billedlogin kunne ikke gennemføres.");
}

export async function fetchChildPictureLoginStatus(studentId: string): Promise<ChildPictureLoginStatus> {
  return apiFetch<ChildPictureLoginStatus>(`/students/${studentId}/child-picture-login`);
}

export async function activateChildPictureLogin(studentId: string): Promise<ChildPictureLoginStatus> {
  return apiFetch<ChildPictureLoginStatus>(`/students/${studentId}/child-picture-login`, { method: "PUT" });
}

export async function fetchOwnChildPictureLoginStatus(): Promise<ChildPictureLoginStatus> {
  return apiFetch<ChildPictureLoginStatus>("/auth/child-picture-login/status");
}

export async function configureOwnChildPictureLogin(sequence: ChildPictureId[]): Promise<ChildPictureLoginStatus> {
  return apiFetch<ChildPictureLoginStatus>("/auth/child-picture-login", {
    method: "PUT",
    body: JSON.stringify({ sequence }),
  });
}

export async function removeChildPictureLogin(studentId: string): Promise<ChildPictureLoginStatus> {
  return apiFetch<ChildPictureLoginStatus>(`/students/${studentId}/child-picture-login`, { method: "DELETE" });
}
