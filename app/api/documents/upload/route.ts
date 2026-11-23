import { NextRequest, NextResponse } from "next/server";

const PYTHON_SERVICE_URL = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";

const ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".jpg",
  ".jpeg",
  ".png",
  ".tiff",
  ".tif",
  ".xlsx",
  ".xls",
  ".csv",
]);

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { error: "No file uploaded. Please supply a 'file' field in multipart form data." },
        { status: 400 }
      );
    }

    const filename = file.name;
    const dotIndex = filename.lastIndexOf(".");
    const ext = dotIndex !== -1 ? filename.slice(dotIndex).toLowerCase() : "";

    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return NextResponse.json(
        {
          error: `Unsupported file format '${ext}'. Allowed formats: PDF, JPG, PNG, TIFF, XLSX, XLS, CSV.`,
        },
        { status: 400 }
      );
    }

    // Forward to Python microservice
    const forwardFormData = new FormData();
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const blob = new Blob([buffer], { type: file.type || "application/octet-stream" });

    forwardFormData.append("file", blob, filename);

    try {
      const response = await fetch(`${PYTHON_SERVICE_URL}/api/v1/documents/upload`, {
        method: "POST",
        body: forwardFormData,
      });

      if (!response.ok) {
        const errorText = await response.text();
        return NextResponse.json(
          { error: `Python parsing service returned status ${response.status}: ${errorText}` },
          { status: response.status }
        );
      }

      const uploadResult = await response.json();
      return NextResponse.json(uploadResult);
    } catch (networkError: any) {
      return NextResponse.json(
        {
          error: "Document processing microservice is currently unreachable.",
          details: networkError.message,
          suggestion: "Ensure python_service is running on port 8000: 'python -m uvicorn python_service.main:app --port 8000'",
        },
        { status: 503 }
      );
    }
  } catch (error: any) {
    return NextResponse.json(
      { error: "Failed to process upload request.", details: error.message },
      { status: 500 }
    );
  }
}
