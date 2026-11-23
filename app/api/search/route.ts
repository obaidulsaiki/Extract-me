import { NextRequest, NextResponse } from "next/server";

const PYTHON_SERVICE_URL = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") || "";
  const status = searchParams.get("status") || "";
  const supplier = searchParams.get("supplier") || "";

  try {
    const url = new URL(`${PYTHON_SERVICE_URL}/api/v1/search`);
    if (q) url.searchParams.set("q", q);
    if (status) url.searchParams.set("status", status);
    if (supplier) url.searchParams.set("supplier", supplier);

    const response = await fetch(url.toString(), { cache: "no-store" });
    if (!response.ok) {
      return NextResponse.json({ error: "Search query failed" }, { status: response.status });
    }
    const data = await response.json();
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 503 });
  }
}
