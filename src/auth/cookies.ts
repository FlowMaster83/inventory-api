import { SESSION_LIFETIME_SECONDS } from "./sessions.js";

export const SESSION_COOKIE = "session";

export function sessionCookie(token: string, secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE}=${token}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    `Max-Age=${SESSION_LIFETIME_SECONDS}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}
