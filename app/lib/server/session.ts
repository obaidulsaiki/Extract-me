/**
 * Sign-in with one shared password (APP_PASSWORD) and a signed cookie that carries the person's name,
 * so the audit trail records who changed what.
 */
export const SESSION_COOKIE = "session";
export const SESSION_SECONDS = 12 * 60 * 60;

const encoder = new TextEncoder();
const toText = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const toBytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** "open" is only for `next dev` on your own computer. A production server refuses to run without a password. */
export function loginMode(): "password" | "open" | "unconfigured" {
  if (process.env.APP_PASSWORD) return "password";
  return process.env.NODE_ENV === "production" ? "unconfigured" : "open";
}

function key() {
  // Changing the password signs everyone out
  const secret = `${process.env.SESSION_SECRET ?? ""}:${process.env.APP_PASSWORD}`;
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function passwordMatches(attempt: string): Promise<boolean> {
  // Verifying a signature compares in constant time
  const signature = await crypto.subtle.sign("HMAC", await key(), encoder.encode(process.env.APP_PASSWORD ?? ""));
  return crypto.subtle.verify("HMAC", await key(), signature, encoder.encode(attempt));
}

export async function createSession(name: string): Promise<string> {
  const body = toText(encoder.encode(JSON.stringify({ name, expires: Date.now() + SESSION_SECONDS * 1000 })));
  return `${body}.${toText(new Uint8Array(await crypto.subtle.sign("HMAC", await key(), encoder.encode(body))))}`;
}

/** The signed-in person's name, or null. */
export async function readSession(cookie: string | undefined): Promise<string | null> {
  const mode = loginMode();
  if (mode === "open") return "local user";
  if (mode === "unconfigured" || !cookie) return null;
  try {
    const [body, signature] = cookie.split(".");
    if (!(await crypto.subtle.verify("HMAC", await key(), toBytes(signature), encoder.encode(body)))) return null;
    const session = JSON.parse(new TextDecoder().decode(toBytes(body)));
    return session.expires > Date.now() ? String(session.name) : null;
  } catch {
    return null;
  }
}
