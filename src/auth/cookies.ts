import { SESSION_LIFETIME_SECONDS } from "./sessions.js";

export const SESSION_COOKIE = "session";

function cookieHeader(value: string, maxAge: number, secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE}=${value}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    `Max-Age=${maxAge}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function sessionCookie(token: string, secure: boolean): string {
  return cookieHeader(token, SESSION_LIFETIME_SECONDS, secure);
}

/** A `Set-Cookie` value that makes the browser delete the session cookie. */
export function clearedSessionCookie(secure: boolean): string {
  return cookieHeader("", 0, secure);
}

/** Reads one cookie value from a `Cookie` header. Returns the first match. */
export function readCookie(
  header: string | undefined,
  name: string,
): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      return part.slice(eq + 1).trim();
    }
  }
  return undefined;
}
