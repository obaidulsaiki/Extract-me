import os
import io
import json
import uuid
import logging
from datetime import datetime, timezone
from typing import Optional, Dict, Any, List
from fastapi import FastAPI, UploadFile, File, HTTPException, Query, Body
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from python_service.schemas import DocumentParseResult, PageContent, TableData
from python_service.parsers.corrupted_handler import validate_file_integrity
from python_service.parsers.pdf_parser import extract_pdf
from python_service.parsers.ocr_engine import extract_image_text
from python_service.parsers.spreadsheet_parser import extract_spreadsheet
from python_service.extraction.extractor import extract_invoice_data
from python_service.extraction.schemas import ExtractedInvoice
from python_service.validation.engine import validate_invoice, reconcile_cross_documents
from python_service.validation.schemas import DocumentValidationReport, CrossDocumentReconciliation
from python_service.db.database import (
    init_db,
    save_document_record,
    get_document_details,
    get_db_connection,
)
from python_service.queue.job_manager import (
    init_job_tables,
    enqueue_document_job,
    get_job_status,
)
from python_service.search.hybrid_search import hybrid_search, keyword_search

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("document-processor")

# Auto-initialize DB on startup
init_db()
init_job_tables()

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

class ExtractTextRequest(BaseModel):
    text: str
    model: Optional[str] = "qwen2.5:3b"

class ReconcileRequest(BaseModel):
    source_invoice: ExtractedInvoice
    target_statement: ExtractedInvoice
    source_name: Optional[str] = "Invoice.pdf"
    target_name: Optional[str] = "Statement.xlsx"

class ManualCorrectionRequest(BaseModel):
    invoice_number: Optional[str] = None
    invoice_date: Optional[str] = None
    supplier_name: Optional[str] = None
    customer_name: Optional[str] = None
    currency: Optional[str] = None
    subtotal: Optional[float] = None
    tax_amount: Optional[float] = None
    total_amount: Optional[float] = None
    line_items: Optional[List[Dict[str, Any]]] = None
    corrected_by: Optional[str] = "user"

@app.get("/health")
@app.get("/api/v1/health")
def health_check():
    return {
        "status": "ok",
        "service": "document-processor",
        "version": "1.0.0"
    }

# 1. Asynchronous Ingestion & Job Creation
@app.post("/api/v1/documents/upload")
async def upload_document_async(file: UploadFile = File(...)):
    raw_name = file.filename or "unknown"
    filename = os.path.basename(raw_name)
    ext = os.path.splitext(filename)[1].lower()
    content_bytes = await file.read()

    if len(content_bytes) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty (0 bytes).")

    # Save initial pending document record
    doc_id = save_document_record(
        filename=filename,
        file_type=ext,
        file_size=len(content_bytes),
        status="QUEUED"
    )

    # Enqueue background processing job
    job_id = enqueue_document_job(
        document_id=doc_id,
        filename=filename,
        content_bytes=content_bytes
    )

    return {
        "document_id": doc_id,
        "job_id": job_id,
        "filename": filename,
        "status": "QUEUED",
        "message": "File received and background parsing job enqueued."
    }

# 2. Job Polling Endpoint
@app.get("/api/v1/jobs/{job_id}")
async def get_job(job_id: str):
    job = get_job_status(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
    return job

# 3. Document Details & Extracted Results
@app.get("/api/v1/documents/{document_id}")
async def get_document(document_id: str):
    doc = get_document_details(document_id)
    if not doc:
        raise HTTPException(status_code=404, detail=f"Document '{document_id}' not found.")
    return doc

# 4. List Documents with Filtering
@app.get("/api/v1/documents")
async def list_documents(
    status: Optional[str] = None,
    supplier: Optional[str] = None,
    limit: int = 50
):
    conn = get_db_connection()
    cursor = conn.cursor()
    conditions = []
    params = []
    if status:
        conditions.append("status = ?")
        params.append(status)
    where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    cursor.execute(f"SELECT * FROM documents {where_clause} ORDER BY created_at DESC LIMIT ?", (*params, limit))
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return {"total": len(rows), "documents": rows}

# 5. Manual Field Correction Endpoint
@app.put("/api/v1/documents/{document_id}/correct")
async def correct_document_fields(document_id: str, correction: ManualCorrectionRequest):
    conn = get_db_connection()
    cursor = conn.cursor()

    cursor.execute("SELECT * FROM document_extractions WHERE document_id = ?", (document_id,))
    ext_row = cursor.fetchone()
    if not ext_row:
        conn.close()
        raise HTTPException(status_code=404, detail=f"No extraction record found for document '{document_id}'.")

    current = dict(ext_row)

    # Apply updates
    updates = {}
    audit_entries = []
    for field in ["invoice_number", "invoice_date", "supplier_name", "customer_name", "currency", "subtotal", "tax_amount", "total_amount"]:
        new_val = getattr(correction, field)
        if new_val is not None:
            old_val = current.get(field)
            if old_val != new_val:
                updates[field] = new_val
                audit_entries.append((
                    f"aud_{uuid.uuid4().hex[:12]}",
                    document_id,
                    "CORRECTION",
                    field,
                    str(old_val),
                    str(new_val),
                    correction.corrected_by or "user",
                    datetime.now(timezone.utc).isoformat()
                ))

    if correction.line_items is not None:
        updates["line_items_json"] = json.dumps(correction.line_items)
        audit_entries.append((
            f"aud_{uuid.uuid4().hex[:12]}",
            document_id,
            "CORRECTION",
            "line_items",
            current.get("line_items_json") or "[]",
            json.dumps(correction.line_items),
            correction.corrected_by or "user",
            datetime.now(timezone.utc).isoformat()
        ))

    if updates:
        set_clause = ", ".join([f"{k} = ?" for k in updates.keys()])
        cursor.execute(f"UPDATE document_extractions SET {set_clause} WHERE document_id = ?", (*updates.values(), document_id))

        for audit in audit_entries:
            cursor.execute("""
            INSERT INTO audit_logs (id, document_id, action, field_name, old_value, new_value, performed_by, timestamp)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, audit)

        conn.commit()

    conn.close()

    # Re-validate with updated fields
    updated_doc = get_document_details(document_id)
    if updated_doc and updated_doc.get("extraction"):
        ext_dict = updated_doc["extraction"]
        from python_service.extraction.schemas import ExtractedInvoice
        extracted_obj = ExtractedInvoice(**ext_dict)
        val_report = validate_invoice(extracted_obj, updated_doc.get("filename", "document"))

        # Update validation record
        conn2 = get_db_connection()
        with conn2:
            conn2.execute("""
            UPDATE document_validations
            SET is_valid = ?, requires_manual_review = ?, error_tags_json = ?, rules_report_json = ?
            WHERE document_id = ?
            """, (
                1 if val_report.is_valid else 0,
                1 if val_report.requires_manual_review else 0,
                json.dumps(val_report.error_tags),
                json.dumps(val_report.model_dump().get("rules", [])),
                document_id
            ))
            new_status = "COMPLETED" if val_report.is_valid else "REVIEW_REQUIRED"
            conn2.execute("UPDATE documents SET status = ? WHERE id = ?", (new_status, document_id))
        conn2.close()

    return {"message": "Document corrected and re-validated successfully.", "document": get_document_details(document_id)}

# Delete Document Endpoint
@app.delete("/api/v1/documents/{document_id}")
async def delete_document(document_id: str):
    conn = get_db_connection()
    with conn:
        conn.execute("DELETE FROM document_extractions WHERE document_id = ?", (document_id,))
        conn.execute("DELETE FROM document_validations WHERE document_id = ?", (document_id,))
        conn.execute("DELETE FROM audit_logs WHERE document_id = ?", (document_id,))
        conn.execute("DELETE FROM background_jobs WHERE document_id = ?", (document_id,))
        cur = conn.execute("DELETE FROM documents WHERE id = ?", (document_id,))
        if cur.rowcount == 0:
            conn.close()
            raise HTTPException(status_code=404, detail=f"Document '{document_id}' not found.")
    conn.close()
    return {"status": "success", "message": f"Document '{document_id}' and all associated records deleted."}

# Reprocess Document Endpoint
@app.post("/api/v1/documents/{document_id}/reprocess")
async def reprocess_document(document_id: str):
    doc = get_document_details(document_id)
    if not doc:
        raise HTTPException(status_code=404, detail=f"Document '{document_id}' not found.")
    raw_text = doc.get("raw_text") or ""
    if not raw_text:
        raise HTTPException(status_code=400, detail="Cannot reprocess document without raw text.")

    job_id = f"job_{uuid.uuid4().hex[:12]}"
    conn = get_db_connection()
    with conn:
        conn.execute(
            "INSERT INTO background_jobs (id, document_id, status, progress, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            (job_id, document_id, "QUEUED", 0.15, datetime.now(timezone.utc).isoformat(), datetime.now(timezone.utc).isoformat())
        )
        conn.execute("UPDATE documents SET status = 'PROCESSING' WHERE id = ?", (document_id,))
    conn.close()

    import threading
    def _worker():
        try:
            from python_service.queue.job_manager import update_job_status
            from python_service.db.database import save_extraction_record, save_validation_record
            update_job_status(job_id, "PROCESSING", 0.50)
            extracted = extract_invoice_data(raw_text)
            save_extraction_record(document_id, extracted.model_dump())
            update_job_status(job_id, "PROCESSING", 0.80)
            val = validate_invoice(extracted, doc.get("filename", "document"))
            save_validation_record(document_id, val.model_dump())
            final_status = "REVIEW_REQUIRED" if val.requires_manual_review else "COMPLETED"
            c = get_db_connection()
            with c:
                c.execute("UPDATE documents SET status = ?, updated_at = ? WHERE id = ?", (final_status, datetime.now(timezone.utc).isoformat(), document_id))
            c.close()
            update_job_status(job_id, "COMPLETED", 1.0)
        except Exception as e:
            from python_service.queue.job_manager import update_job_status
            update_job_status(job_id, "FAILED", 1.0, error=str(e))

    t = threading.Thread(target=_worker, daemon=True)
    t.start()
    return {"status": "success", "job_id": job_id, "message": "Reprocessing started in background."}

# Cross-Document Reconciliation Endpoint
class ReconcileDocIdsRequest(BaseModel):
    invoice_doc_id: str
    statement_doc_id: str

@app.post("/api/v1/reconcile")
async def reconcile_documents_endpoint(req: ReconcileDocIdsRequest):
    inv_doc = get_document_details(req.invoice_doc_id)
    stmt_doc = get_document_details(req.statement_doc_id)
    if not inv_doc or not stmt_doc:
        raise HTTPException(status_code=404, detail="One or both documents not found.")

    from python_service.extraction.schemas import ExtractedInvoice
    inv_data = ExtractedInvoice(**(inv_doc.get("extraction") or {}))
    stmt_data = ExtractedInvoice(**(stmt_doc.get("extraction") or {}))

    report = reconcile_cross_documents(
        source_invoice=inv_data,
        target_statement=stmt_data,
        source_filename=inv_doc.get("filename", "Invoice"),
        target_filename=stmt_doc.get("filename", "Statement")
    )
    return report.model_dump()

# 6. Hybrid Search Endpoint
@app.get("/api/v1/search")
async def search_documents_endpoint(
    q: Optional[str] = Query(None, description="Keyword or semantic natural language query"),
    status: Optional[str] = Query(None, description="Document status filter"),
    supplier: Optional[str] = Query(None, description="Supplier name filter"),
    limit: int = 20
):
    results = hybrid_search(query=q, status=status, supplier=supplier, limit=limit)
    return {"query": q, "count": len(results), "results": results}

# Synchronous endpoints for direct pipeline testing
@app.post("/api/v1/extract", response_model=ExtractedInvoice)
async def extract_from_text(req: ExtractTextRequest):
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

    is_valid, error_msg = validate_file_integrity(content_bytes, filename)
    if not is_valid:
        return DocumentParseResult(
            filename=filename, file_type=ext, total_pages=0, text_length=0,
            status="corrupted", error=error_msg
        )

    if ext == ".pdf":
        parse_res = extract_pdf(content_bytes, filename)
    elif ext in [".jpg", ".jpeg", ".png", ".tif", ".tiff"]:
        page = extract_image_text(content_bytes, filename)
        parse_res = DocumentParseResult(
            filename=filename, file_type=ext, total_pages=1, text_length=len(page.text),
            status="success", pages=[page], raw_metadata={"image_format": ext}
        )
    elif ext in [".xlsx", ".xls", ".csv"]:
        parse_res = extract_spreadsheet(content_bytes, filename)
    else:
        return DocumentParseResult(filename=filename, file_type=ext, status="error", error=f"Unsupported format: {ext}")

    if extract and parse_res and parse_res.status == "success":
        combined_text = "\n\n".join([p.text for p in parse_res.pages if p.text])
        if combined_text:
            extracted_obj = extract_invoice_data(combined_text)
            parse_res.extracted_data = extracted_obj.model_dump()
            validation_report = validate_invoice(extracted_obj, filename)
            parse_res.validation_report = validation_report.model_dump()

    return parse_res

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
