import type { FastifyReply } from "fastify";

// Sessionen lever som HttpOnly-cookie udstedt af API'et – aldrig i localStorage.
export const SESSION_COOKIE = "pil.token";
const SESSION_COOKIE_MAX_AGE_SECONDS = 12 * 60 * 60;

export function issueSessionCookie(reply: FastifyReply, token: string) {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
  });
}
