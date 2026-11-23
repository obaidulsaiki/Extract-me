import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";

const PYTHON_SERVICE_URL = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";

const SAMPLES = [
  { filename: "pdf_01_clean.pdf", title: "Clean Digital Invoice (PDF)", type: "pdf", desc: "Single-item cloud hosting tax invoice" },
  { filename: "pdf_02_multi_item.pdf", title: "Multi-Item Invoice (PDF)", type: "pdf", desc: "Hardware and consulting invoice with 3 line items" },
  { filename: "img_01_restaurant.png", title: "Restaurant Receipt (PNG)", type: "image", desc: "Scanned restaurant bill requiring OCR parsing" },
  { filename: "sheet_01_transactions.xlsx", title: "Financial Ledger (XLSX)", type: "spreadsheet", desc: "Multi-row ledger of accounts and payments" },
];

export async function GET() {
  return NextResponse.json({ samples: SAMPLES });
}

export async function POST(request: NextRequest) {
  try {
    const { filename } = await request.json();
    const filePath = path.join(process.cwd(), "benchmark_data", filename);

    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: `Sample file ${filename} not found on disk.` }, { status: 404 });
    }

    const fileBuffer = fs.readFileSync(filePath);
    const forwardFormData = new FormData();
    const blob = new Blob([fileBuffer], { type: "application/octet-stream" });
    forwardFormData.append("file", blob, filename);

    const response = await fetch(`${PYTHON_SERVICE_URL}/api/v1/documents/upload`, {
      method: "POST",
      body: forwardFormData,
    });

    if (!response.ok) {
      const errText = await response.text();
      return NextResponse.json({ error: `Upload failed: ${errText}` }, { status: response.status });
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
