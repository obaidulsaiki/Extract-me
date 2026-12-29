import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { callBackend, problem, relay, requireUser } from "../../lib/server/backend";

const SAMPLES = [
  { filename: "pdf_02_multi_item.pdf", title: "Invoice with three items" },
  { filename: "pdf_03_arithmetic_error.pdf", title: "Invoice that does not add up" },
  { filename: "sheet_05_quarterly_audit.xlsx", title: "Ledger with three sheets" },
  { filename: "img_01_restaurant.png", title: "Scanned receipt" },
];

export async function GET(request: NextRequest) {
  const user = await requireUser(request);
  return typeof user === "string" ? NextResponse.json({ samples: SAMPLES }) : user;
}

export async function POST(request: NextRequest) {
  const user = await requireUser(request);
  if (typeof user !== "string") return user;
  const body = await request.json().catch(() => null);
  // Only listed files can be opened, so a path cannot escape the samples folder
  const sample = SAMPLES.find((s) => s.filename === body?.filename);
  if (!sample) return problem("There is no sample with that name.", 404);
  const content = await readFile(path.join(process.cwd(), "benchmark_data", sample.filename)).catch(() => null);
  if (!content) return problem("The sample files are not installed on this server.", 404);
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(content)]), sample.filename);
  return relay(callBackend("/api/v1/documents/upload", { method: "POST", body: form }));
}
