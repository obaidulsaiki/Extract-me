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
from python_service.extraction.extractor import extract_invoice_data
from python_service.extraction.schemas import ExtractedInvoice
from python_service.validation.engine import validate_invoice, reconcile_cross_documents
from python_service.validation.schemas import DocumentValidationReport, CrossDocumentReconciliation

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

from pydantic import BaseModel

class ExtractTextRequest(BaseModel):
    text: str
    model: Optional[str] = "qwen2.5:3b"

class ReconcileRequest(BaseModel):
    source_invoice: ExtractedInvoice
    target_statement: ExtractedInvoice
    source_name: Optional[str] = "Invoice.pdf"
    target_name: Optional[str] = "Statement.xlsx"

@app.post("/api/v1/extract", response_model=ExtractedInvoice)
async def extract_from_text(req: ExtractTextRequest):
    logger.info(f"Extracting structured invoice data using model: {req.model}")
    return extract_invoice_data(req.text, model=req.model or "qwen2.5:3b")

@app.post("/api/v1/validate", response_model=DocumentValidationReport)
async def validate_document_data(invoice: ExtractedInvoice, filename: str = "document"):
    return validate_invoice(invoice, filename)

@app.post("/api/v1/reconcile", response_model=CrossDocumentReconciliation)
async def reconcile_documents(req: ReconcileRequest):
    return reconcile_cross_documents(
        req.source_invoice,
        req.target_statement,
        req.source_name or "Invoice.pdf",
        req.target_name or "Statement.xlsx"
    )

@app.post("/api/v1/parse", response_model=DocumentParseResult)
async def parse_document(file: UploadFile = File(...), extract: bool = False):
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
        parse_res = None
        if ext == ".pdf":
            parse_res = extract_pdf(content_bytes, filename)
        elif ext in [".jpg", ".jpeg", ".png", ".tif", ".tiff"]:
            page = extract_image_text(content_bytes, filename)
            parse_res = DocumentParseResult(
                filename=filename,
                file_type=ext,
                total_pages=1,
                text_length=len(page.text),
                status="success",
                pages=[page],
                raw_metadata={"image_format": ext}
            )
        elif ext in [".xlsx", ".xls", ".csv"]:
            parse_res = extract_spreadsheet(content_bytes, filename)
        else:
            return DocumentParseResult(
                filename=filename,
                file_type=ext,
                status="error",
                error=f"Unsupported file extension: {ext}"
            )

        # 3. Optional structured AI extraction & validation
        if extract and parse_res and parse_res.status == "success":
            combined_text = "\n\n".join([p.text for p in parse_res.pages if p.text])
            if combined_text:
                extracted_obj = extract_invoice_data(combined_text)
                parse_res.extracted_data = extracted_obj.model_dump()
                validation_report = validate_invoice(extracted_obj, filename)
                parse_res.validation_report = validation_report.model_dump()

        return parse_res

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
