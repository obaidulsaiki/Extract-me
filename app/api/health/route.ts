import { NextResponse } from "next/server";

const PYTHON_SERVICE_URL = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";

export async function GET() {
  let backendOnline = false;
  let backendData: any = null;

  try {
    const res = await fetch(`${PYTHON_SERVICE_URL}/api/v1/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
    if (res.ok) {
      backendOnline = true;
      backendData = await res.json();
    }
  } catch {
    backendOnline = false;
  }

  return NextResponse.json(
    {
      status: backendOnline ? "ok" : "degraded",
      service: "document-intelligence-web",
      backend: {
        online: backendOnline,
        url: PYTHON_SERVICE_URL,
        details: backendData,
      },
      version: "1.0.0",
      timestamp: new Date().toISOString(),
    },
    { status: backendOnline ? 200 : 503 }
  );
}
