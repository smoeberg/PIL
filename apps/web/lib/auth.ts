import { apiBaseUrl } from "./api";

export type SessionUser = {
  id: string;
  displayName: string | null;
  email: string | null;
};

export type Me = {
  user: SessionUser;
  teacherOf: { relationshipId: string; student: { id: string; displayName: string | null } }[];
  studentOf: { relationshipId: string; teacher: { id: string; displayName: string | null } }[];
};

export type Assignment = {
  id: string;
  title: string;
  instructions: string | null;
  pieceVersion: { piece: { title: string; composer: string | null } };
  steps: { id: string; position: number; title: string; instruction: string | null }[];
};

export type Piece = {
  id: string;
  title: string;
  composer: string | null;
  versions: { id: string; version: number }[];
};

const TOKEN_KEY = "pil.token";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  window.localStorage.removeItem(TOKEN_KEY);
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  const token = getToken();
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (init?.body && !headers.has("content-type")) headers.set("content-type", "application/json");

  const response = await fetch(`${apiBaseUrl}${path}`, { ...init, headers });
  if (!response.ok) {
    if (response.status === 401) clearToken();
    throw new ApiError(response.status, `API-kald fejlede (${response.status}).`);
  }
  return (await response.json()) as T;
}

export async function devLogin(email: string) {
  const response = await fetch(`${apiBaseUrl}/auth/dev-login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!response.ok) {
    const message = response.status === 404 ? "Ingen bruger med den e-mail." : "Login fejlede.";
    throw new ApiError(response.status, message);
  }
  const data = (await response.json()) as { token: string };
  setToken(data.token);
}
