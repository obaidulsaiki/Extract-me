import os
import io
import logging
from typing import Optional
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from python_service.schemas import DocumentParseResult, PageContent, TableData
from python_service.parsers.corrupted_handler import validate_file_integrity
from python_service.parsers.pdf_parser import extract_pdf
from python_service.parsers.ocr_engine import extract_image_text
from python_service.parsers.spreadsheet_parser import extract_spreadsheet

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("document-processor")

app = FastAPI(
    title="Document Intelligence Engine",
    description="High-performance ingestion, OCR, table extraction, and text parsing microservice.",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": "document-processor",
        "version": "1.0.0"
    }

@app.post("/api/v1/parse", response_model=DocumentParseResult)
async def parse_document(file: UploadFile = File(...)):
    filename = file.filename or "unknown"
    ext = os.path.splitext(filename)[1].lower()
    content_bytes = await file.read()

    logger.info(f"Processing document: '{filename}' ({len(content_bytes)} bytes)")

    # 1. File corruption and integrity check
    is_valid, error_msg = validate_file_integrity(content_bytes, filename)
    if not is_valid:
        logger.warning(f"File integrity check failed for {filename}: {error_msg}")
        return DocumentParseResult(
            filename=filename,
            file_type=ext,
            total_pages=0,
            text_length=0,
            status="corrupted",
            error=error_msg
        )

    # 2. Dispatch to format-specific parser
    try:
        if ext == ".pdf":
            return extract_pdf(content_bytes, filename)

        elif ext in [".jpg", ".jpeg", ".png", ".tif", ".tiff"]:
            page = extract_image_text(content_bytes, filename)
            return DocumentParseResult(
                filename=filename,
                file_type=ext,
                total_pages=1,
                text_length=len(page.text),
                status="success",
                pages=[page],
                raw_metadata={"image_format": ext}
            )

        elif ext in [".xlsx", ".xls", ".csv"]:
            return extract_spreadsheet(content_bytes, filename)

        else:
            return DocumentParseResult(
                filename=filename,
                file_type=ext,
                status="error",
                error=f"Unsupported file extension: {ext}"
            )

    except Exception as e:
        logger.error(f"Unexpected parsing exception for {filename}: {str(e)}", exc_info=True)
        return DocumentParseResult(
            filename=filename,
            file_type=ext,
            status="error",
            error=f"Internal parser error: {str(e)}"
        )

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
