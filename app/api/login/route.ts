import { NextRequest, NextResponse } from "next/server";
import { problem, sameSite } from "../../lib/server/backend";
import { SESSION_COOKIE, SESSION_SECONDS, createSession, loginMode, passwordMatches } from "../../lib/server/session";

const WINDOW_MS = 60_000;
const MAX_FAILURES = 10;
let failures: number[] = [];

export async function POST(request: NextRequest) {
  if (loginMode() !== "password") return problem("Sign-in is not set up on this server.", 503);
  if (!sameSite(request)) return problem("Requests from other websites are not allowed.", 403);
  failures = failures.filter((time) => time > Date.now() - WINDOW_MS);
  if (failures.length >= MAX_FAILURES) return problem("Too many wrong passwords. Try again in a minute.", 429);

  const body = await request.json().catch(() => null);
  const name = String(body?.name ?? "").trim().slice(0, 80);
  if (!name) return problem("Enter your name.", 400);
  if (!(await passwordMatches(String(body?.password ?? "")))) {
    failures.push(Date.now());
    return problem("That password is not right.", 401);
  }
  const response = NextResponse.json({ name });
  response.cookies.set(SESSION_COOKIE, await createSession(name), {
    httpOnly: true,
    sameSite: "lax",
    secure: (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol).startsWith("https"),
    maxAge: SESSION_SECONDS,
    path: "/",
  });
  return response;
}
