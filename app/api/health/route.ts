import { NextResponse } from "next/server";
import { callBackend } from "../../lib/server/backend";

export const dynamic = "force-dynamic";

/** For container health checks. Open to anyone, so it reveals nothing but up or down. */
export async function GET() {
  const online = await callBackend("/api/v1/health", { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
  return NextResponse.json({ status: online ? "ok" : "degraded" }, { status: online ? 200 : 503 });
}
