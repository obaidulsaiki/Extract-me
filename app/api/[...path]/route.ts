import { NextRequest } from "next/server";
import { callBackend, problem, relay, requireUser } from "../../lib/server/backend";

const DOC = "documents/doc_[0-9a-f]{12}";
// Only these backend routes are reachable from the browser
const ROUTES: Record<string, RegExp> = {
  GET: new RegExp(`^(documents|${DOC}|${DOC}/file|jobs/job_[0-9a-f]{12}|search|export\\.csv|ready)$`),
  POST: new RegExp(`^(documents/upload|${DOC}/(reprocess|approve)|reconcile)$`),
  PUT: new RegExp(`^${DOC}/correct$`),
  DELETE: new RegExp(`^${DOC}$`),
};

async function handle(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  if (!ROUTES[request.method]?.test(path)) return problem("Not found.", 404);
  const user = await requireUser(request);
  if (typeof user !== "string") return user;

  const target = `/api/v1/${path}${request.nextUrl.search}`;
  if (path === "documents/upload") {
    // Streamed, so a large file is never held in this server's memory
    return relay(callBackend(target, {
      method: "POST",
      headers: { "Content-Type": request.headers.get("content-type") ?? "" },
      body: request.body,
      duplex: "half",
    }));
  }
  if (request.method === "GET" || request.method === "DELETE" || path.endsWith("/reprocess")) {
    return relay(callBackend(target, { method: request.method }));
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return problem("The request body must be JSON.", 400);
  // The name on the audit trail comes from the session, never from the browser
  if (path.endsWith("/correct")) body.corrected_by = user;
  if (path.endsWith("/approve")) body.approved_by = user;
  return relay(callBackend(target, { method: request.method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}

export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
