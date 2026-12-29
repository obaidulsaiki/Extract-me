import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, loginMode, readSession } from "./session";

const BACKEND = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";

export const problem = (error: string, status: number) => NextResponse.json({ error }, { status });

export function callBackend(path: string, init: RequestInit & { duplex?: "half" } = {}) {
  const headers = new Headers(init.headers);
  if (process.env.BACKEND_API_KEY) headers.set("X-API-Key", process.env.BACKEND_API_KEY);
  return fetch(`${BACKEND}${path}`, { ...init, headers, cache: "no-store" });
}

/** Returns the person's name, or the response to send when the request is not allowed. */
export async function requireUser(request: NextRequest): Promise<string | NextResponse> {
  if (loginMode() === "unconfigured") return problem("Set APP_PASSWORD before running this server.", 503);
  const user = await readSession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return problem("Your session has ended. Please sign in again.", 401);
  return sameSite(request) ? user : problem("Requests from other websites are not allowed.", 403);
}

/** Stops other websites from posting to this server through someone's browser. */
export function sameSite(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (request.method === "GET" || !origin) return true;
  try {
    return new URL(origin).host === (request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  } catch {
    return false;
  }
}

/** Passes a backend answer on, with errors in one consistent shape. */
export async function relay(call: Promise<Response>): Promise<Response> {
  let response: Response;
  try {
    response = await call;
  } catch {
    return problem("The processing service is not reachable. Check that it is running.", 503);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail : "The request could not be completed.";
    return problem(response.status === 401 ? "The website and the processing service use different API keys." : detail, response.status === 401 ? 502 : response.status);
  }
  const headers = new Headers();
  for (const name of ["content-type", "content-disposition", "cache-control", "x-content-type-options", "x-request-id"]) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(response.body, { status: response.status, headers });
}
