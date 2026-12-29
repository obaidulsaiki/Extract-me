import csv
import hmac
import io
import json
import logging
import os
import shutil
import threading
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import Depends, FastAPI, File, Header, HTTPException, Query, Request, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from python_service.db.database import (
    data_dir,
    get_db_connection,
    get_document_details,
    init_db,
    save_document_record,
    save_validation_record,
)
from python_service.extraction.extractor import extract_document, extract_invoice_data
from python_service.extraction.ollama_client import DEFAULT_MODEL, ollama_ready, warm_up_model
from python_service.extraction.schemas import ExtractedInvoice, LineItem
from python_service.logging_setup import configure_logging, request_id
from python_service.parsers.corrupted_handler import MAX_FILE_SIZE
from python_service.parsers.ocr_engine import available_engine
from python_service.parsers.router import SUPPORTED_TYPES, parse_file
from python_service.queue.job_manager import (
    enqueue_document_job,
    enqueue_text_reprocess,
    get_job_status,
    init_job_tables,
    pending_jobs,
    resume_interrupted_jobs,
    validate_stored_document,
)
from python_service.schemas import DocumentParseResult
from python_service.search.hybrid_search import hybrid_search, remove_vector
from python_service.storage import delete_upload, load_upload, save_upload
from python_service.validation.engine import reconcile_cross_documents, validate_invoice
from python_service.validation.schemas import CrossDocumentReconciliation, DocumentValidationReport

configure_logging()
logger = logging.getLogger("document-processor")

VERSION = "2.0.0"
MAX_FILENAME = 200
ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]

@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    init_job_tables()
    resume_interrupted_jobs()
    threading.Thread(target=warm_up_model, daemon=True).start()
    yield

def require_api_key(x_api_key: str = Header(default="")):
    """Only enforced when BACKEND_API_KEY is set, which every deployment outside this computer should do."""
    expected = os.getenv("BACKEND_API_KEY", "")
    if expected and not hmac.compare_digest(x_api_key.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Missing or wrong API key.")

app = FastAPI(
    lifespan=lifespan,
    title="Document Intelligence Engine",
    description="Reads invoices, receipts and ledgers, checks the numbers and reconciles them.",
    version=VERSION
)
secured = [Depends(require_api_key)]

if ALLOWED_ORIGINS:
    app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS, allow_methods=["*"], allow_headers=["*"])

@app.middleware("http")
async def trace_requests(request: Request, call_next):
    rid = uuid.uuid4().hex[:12]
    request_id.set(rid)
    started = time.perf_counter()
    response = await call_next(request)
    response.headers["X-Request-ID"] = rid
    response.headers["X-Content-Type-Options"] = "nosniff"
    if not request.url.path.endswith(("/health", "/ready")):
        logger.info(f"{request.method} {request.url.path} {response.status_code} {(time.perf_counter() - started) * 1000:.0f}ms")
    return response

class ExtractTextRequest(BaseModel):
    text: str = Field(max_length=200_000)
    model: Optional[str] = None

class ReconcileDocIdsRequest(BaseModel):
    invoice_doc_id: str
    statement_doc_id: str

class ManualCorrectionRequest(BaseModel):
    """Fields left out stay as they are. A field sent as null is cleared."""
    invoice_number: Optional[str] = None
    invoice_date: Optional[str] = None
    supplier_name: Optional[str] = None
    customer_name: Optional[str] = None
    currency: Optional[str] = None
    subtotal: Optional[float] = None
    tax_amount: Optional[float] = None
    total_amount: Optional[float] = None
    line_items: Optional[List[LineItem]] = None
    corrected_by: Optional[str] = "user"

class ApprovalRequest(BaseModel):
    approved_by: Optional[str] = "user"

EDITABLE = ("invoice_number", "invoice_date", "supplier_name", "customer_name", "currency", "subtotal", "tax_amount", "total_amount")

def _now() -> str:
    return datetime.now(timezone.utc).isoformat()

def _document_or_404(document_id: str) -> dict:
    doc = get_document_details(document_id)
    if not doc:
        raise HTTPException(status_code=404, detail=f"Document '{document_id}' not found.")
    return doc

def _audit(conn, document_id: str, action: str, field: str, old: str, new: str, who: Optional[str]):
    conn.execute("""
    INSERT INTO audit_logs (id, document_id, action, field_name, old_value, new_value, performed_by, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (f"aud_{uuid.uuid4().hex[:12]}", document_id, action, field, old, new, (who or "user")[:80], _now()))

# ---------------------------------------------------------------- health

@app.get("/health")
@app.get("/api/v1/health")
def health_check():
    """Is the process alive? Used by container health checks."""
    return {"status": "ok", "service": "document-processor", "version": VERSION}

@app.get("/api/v1/ready", dependencies=secured)
def readiness(response: Response):
    """Can it do useful work? Reports each dependency separately."""
    try:
        waiting, database = pending_jobs(), True
    except Exception as e:
        logger.error(f"Database check failed: {e}")
        waiting, database = None, False
    free_mb = shutil.disk_usage(data_dir()).free // (1024 * 1024)
    ready = database and free_mb > 200
    if not ready:
        response.status_code = 503
    return {
        "status": "ready" if ready else "not_ready",
        "database": database,
        "ai_model": {"name": DEFAULT_MODEL, "available": ollama_ready()},
        "ocr_engine": available_engine(),
        "jobs_waiting": waiting,
        "free_disk_mb": free_mb,
    }

# ---------------------------------------------------------------- documents

@app.post("/api/v1/documents/upload", dependencies=secured)
async def upload_document_async(file: UploadFile = File(...)):
    # Browsers on Windows may send a full path
    filename = os.path.basename((file.filename or "unknown").replace("\\", "/"))[-MAX_FILENAME:]
    ext = os.path.splitext(filename)[1].lower()
    if ext not in SUPPORTED_TYPES:
        raise HTTPException(status_code=415, detail=f"Unsupported file type '{ext}'. Use PDF, JPG, PNG, TIFF, XLSX, XLS or CSV.")

    chunks, size = [], 0
    while chunk := await file.read(1024 * 1024):
        size += len(chunk)
        if size > MAX_FILE_SIZE:
            raise HTTPException(status_code=413, detail=f"The file is larger than the {MAX_FILE_SIZE // (1024 * 1024)} MB limit.")
        chunks.append(chunk)
    if size == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty (0 bytes).")
    return await run_in_threadpool(_store_and_queue, filename, ext, b"".join(chunks))

def _store_and_queue(filename: str, ext: str, content: bytes) -> dict:
    doc_id = save_document_record(filename=filename, file_type=ext, file_size=len(content), status="QUEUED")
    try:
        save_upload(doc_id, content)
    except OSError as e:
        logger.error(f"Could not store {doc_id}: {e}")
        conn = get_db_connection()
        with conn:
            conn.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
        conn.close()
        raise HTTPException(status_code=507, detail="The server could not store this file. Check its free disk space.")
    return {
        "document_id": doc_id,
        "job_id": enqueue_document_job(doc_id, filename),
        "filename": filename,
        "status": "QUEUED",
        "message": "File received and background parsing job enqueued."
    }

@app.get("/api/v1/jobs/{job_id}", dependencies=secured)
def get_job(job_id: str):
    job = get_job_status(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
    return job

@app.get("/api/v1/documents", dependencies=secured)
def list_documents(
    status: Optional[str] = None,
    supplier: Optional[str] = None,
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0)
):
    conditions, params = [], []
    if status:
        conditions.append("d.status = ?")
        params.append(status)
    if supplier:
        conditions.append("e.supplier_name LIKE ?")
        params.append(f"%{supplier}%")
    where = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    source = f"FROM documents d LEFT JOIN document_extractions e ON e.document_id = d.id {where}"
    conn = get_db_connection()
    rows = conn.execute(f"""
        SELECT d.id, d.filename, d.file_type, d.file_size, d.status, d.total_pages, d.error_message, d.created_at, d.updated_at,
               e.invoice_number, e.invoice_date, e.supplier_name, e.currency, e.total_amount, e.kind,
               json_array_length(COALESCE(e.records_json, '[]')) AS record_count,
               (SELECT v.error_tags_json FROM document_validations v WHERE v.document_id = d.id LIMIT 1) AS tags
        {source} ORDER BY d.created_at DESC LIMIT ? OFFSET ?
    """, (*params, limit, offset)).fetchall()
    total = conn.execute(f"SELECT COUNT(*) {source}", params).fetchone()[0]
    counts = {r["status"]: r["n"] for r in conn.execute("SELECT status, COUNT(*) AS n FROM documents GROUP BY status")}
    conn.close()
    documents = [{**dict(r), "error_tags": json.loads(r["tags"] or "[]")} for r in rows]
    for doc in documents:
        del doc["tags"]
    return {"total": total, "counts": counts, "documents": documents}

EXPORT_COLUMNS = ["file", "status", "source", "invoice_number", "invoice_date", "supplier_name", "customer_name", "currency", "subtotal", "tax_amount", "total_amount"]

@app.get("/api/v1/export.csv", dependencies=secured)
def export_csv(status: Optional[str] = None):
    """Every invoice as one row, including each invoice inside ledgers and batches."""
    def safe(value):
        # Stops spreadsheet programs from running text that starts like a formula
        return "'" + value if isinstance(value, str) and value[:1] in ("=", "+", "-", "@", "\t", "\r") else value

    conn = get_db_connection()
    rows = conn.execute(f"""
        SELECT d.filename, d.status, e.* FROM documents d JOIN document_extractions e ON e.document_id = d.id
        {'WHERE d.status = ?' if status else ''} ORDER BY d.created_at DESC
    """, (status,) if status else ()).fetchall()
    conn.close()
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(EXPORT_COLUMNS)
    for row in rows:
        for record in json.loads(row["records_json"] or "[]") or [dict(row)]:
            writer.writerow([safe(v) for v in (row["filename"], row["status"], record.get("source"), *(record.get(c) for c in EXPORT_COLUMNS[3:]))])
    return Response("\ufeff" + out.getvalue(), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": 'attachment; filename="invoices.csv"'})

@app.get("/api/v1/documents/{document_id}", dependencies=secured)
def get_document(document_id: str):
    doc = _document_or_404(document_id)
    doc["has_file"] = load_upload(document_id, exists_only=True) is not None
    return doc

INLINE_TYPES = {".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg"}

@app.get("/api/v1/documents/{document_id}/file", dependencies=secured)
def get_original_file(document_id: str):
    doc = _document_or_404(document_id)
    content = load_upload(document_id)
    if content is None:
        raise HTTPException(status_code=404, detail="The original file was not kept for this document.")
    media_type = INLINE_TYPES.get(doc["file_type"], "application/octet-stream")
    disposition = "inline" if doc["file_type"] in INLINE_TYPES else f'attachment; filename="document{doc["file_type"]}"'
    return Response(content, media_type=media_type, headers={"Content-Disposition": disposition, "Cache-Control": "private, no-store"})

@app.put("/api/v1/documents/{document_id}/correct", dependencies=secured)
def correct_document_fields(document_id: str, correction: ManualCorrectionRequest):
    doc = _document_or_404(document_id)
    current = doc["extraction"]
    if not current:
        raise HTTPException(status_code=409, detail="This document has no extracted data to correct. Reprocess it first.")

    updates = {}
    for field in correction.model_fields_set & set(EDITABLE):
        value = getattr(correction, field)
        if isinstance(value, str):
            value = value.strip() or None
        if value != current.get(field):
            updates[field] = value
    line_items = None
    if correction.line_items is not None:
        line_items = [i.model_dump() for i in correction.line_items]
        if line_items == current["line_items"]:
            line_items = None

    if updates or line_items is not None:
        # A person has now checked these, so they no longer count as uncertain
        confidence = {**current["confidence_scores"], **{f: (0.0 if v is None else 1.0) for f, v in updates.items()}}
        method = "human_reviewed" if current["extraction_method"] == "deterministic_regex_fallback" else current["extraction_method"]
        merged = {**current, **updates}
        columns = {
            **updates,
            "confidence_scores_json": json.dumps(confidence),
            "missing_fields_json": json.dumps([f for f in ("invoice_number", "invoice_date", "supplier_name", "total_amount") if merged[f] is None]),
            "extraction_method": method,
        }
        if line_items is not None:
            columns["line_items_json"] = json.dumps(line_items)
        conn = get_db_connection()
        with conn:
            conn.execute(
                f"UPDATE document_extractions SET {', '.join(f'{c} = ?' for c in columns)} WHERE document_id = ?",
                (*columns.values(), document_id))
            for field, value in updates.items():
                _audit(conn, document_id, "CORRECTION", field, str(current.get(field)), str(value), correction.corrected_by)
            if line_items is not None:
                _audit(conn, document_id, "CORRECTION", "line_items", json.dumps(current["line_items"]), json.dumps(line_items), correction.corrected_by)
        conn.close()

        report = validate_stored_document(document_id, ExtractedInvoice(**get_document_details(document_id)["extraction"]), doc["filename"])
        save_validation_record(document_id, report.model_dump())
        _set_status(document_id, "REVIEW_REQUIRED" if report.requires_manual_review else "COMPLETED")

    return {"message": "Document corrected and re-validated successfully.", "document": get_document_details(document_id)}

def _set_status(document_id: str, status: str):
    conn = get_db_connection()
    with conn:
        conn.execute("UPDATE documents SET status = ?, updated_at = ? WHERE id = ?", (status, _now(), document_id))
    conn.close()

@app.post("/api/v1/documents/{document_id}/approve", dependencies=secured)
def approve_document(document_id: str, approval: ApprovalRequest):
    """A reviewer accepts a flagged document as it is. The failed checks stay on record."""
    doc = _document_or_404(document_id)
    if doc["status"] != "REVIEW_REQUIRED":
        raise HTTPException(status_code=409, detail="Only documents waiting for review can be approved.")
    conn = get_db_connection()
    with conn:
        conn.execute("UPDATE documents SET status = 'COMPLETED', updated_at = ? WHERE id = ?", (_now(), document_id))
        conn.execute("UPDATE document_validations SET requires_manual_review = 0 WHERE document_id = ?", (document_id,))
        _audit(conn, document_id, "APPROVAL", "status", ", ".join(doc["validation"]["error_tags"]) if doc["validation"] else "", "Approved", approval.approved_by)
    conn.close()
    return {"message": "Document approved.", "document": get_document_details(document_id)}

@app.delete("/api/v1/documents/{document_id}", dependencies=secured)
def delete_document(document_id: str):
    _document_or_404(document_id)
    conn = get_db_connection()
    with conn:
        for table in ("document_extractions", "document_validations", "audit_logs", "background_jobs", "documents_fts"):
            conn.execute(f"DELETE FROM {table} WHERE document_id = ?", (document_id,))
        conn.execute("DELETE FROM documents WHERE id = ?", (document_id,))
    conn.close()
    delete_upload(document_id)
    remove_vector(document_id)
    return {"status": "success", "message": f"Document '{document_id}' and all associated records deleted."}

@app.post("/api/v1/documents/{document_id}/reprocess", dependencies=secured)
def reprocess_document(document_id: str):
    doc = _document_or_404(document_id)
    if doc["status"] in ("QUEUED", "PROCESSING"):
        raise HTTPException(status_code=409, detail="This document is already being processed.")
    has_file = load_upload(document_id, exists_only=True) is not None
    if not has_file and not doc.get("raw_text"):
        raise HTTPException(status_code=400, detail="The original file was not kept for this document. Please upload it again.")

    conn = get_db_connection()
    with conn:
        conn.execute("UPDATE documents SET status = 'PROCESSING', error_message = NULL WHERE id = ?", (document_id,))
    conn.close()
    if has_file:
        job_id = enqueue_document_job(document_id, doc["filename"])
    else:
        job_id = enqueue_text_reprocess(document_id, doc["filename"], doc["raw_text"])
    return {"status": "success", "job_id": job_id, "document_id": document_id, "message": "Reprocessing started in background."}

# ---------------------------------------------------------------- reconcile and search

@app.post("/api/v1/reconcile", response_model=CrossDocumentReconciliation, dependencies=secured)
def reconcile_documents_endpoint(req: ReconcileDocIdsRequest):
    sides = []
    for document_id in (req.invoice_doc_id, req.statement_doc_id):
        doc = _document_or_404(document_id)
        if not doc["extraction"]:
            raise HTTPException(status_code=409, detail=f"{doc['filename']} has no extracted data yet.")
        sides.append((doc["filename"], ExtractedInvoice(**doc["extraction"])))
    (source_name, source), (target_name, target) = sides
    return reconcile_cross_documents(source, target, source_name, target_name)

@app.get("/api/v1/search", dependencies=secured)
def search_documents_endpoint(
    q: Optional[str] = Query(None, max_length=500, description="Words, an invoice number or a plain-language question"),
    status: Optional[str] = Query(None, description="Document status filter"),
    supplier: Optional[str] = Query(None, description="Supplier name filter"),
    limit: int = Query(20, ge=1, le=200)
):
    results = hybrid_search(query=q, status=status, supplier=supplier, limit=limit)
    return {"query": q, "count": len(results), "results": results}

# ---------------------------------------------------------------- direct access to pipeline steps

@app.post("/api/v1/extract", response_model=ExtractedInvoice, dependencies=secured)
def extract_from_text(req: ExtractTextRequest):
    return extract_invoice_data(req.text, model=req.model or DEFAULT_MODEL)

@app.post("/api/v1/validate", response_model=DocumentValidationReport, dependencies=secured)
def validate_document_data(invoice: ExtractedInvoice, filename: str = "document"):
    return validate_invoice(invoice, filename)

@app.post("/api/v1/parse", response_model=DocumentParseResult, dependencies=secured)
def parse_document(file: UploadFile = File(...), extract: bool = False):
    content = file.file.read(MAX_FILE_SIZE + 1)
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail=f"The file is larger than the {MAX_FILE_SIZE // (1024 * 1024)} MB limit.")
    filename = os.path.basename(file.filename or "unknown")
    result = parse_file(content, filename, include_tables=True)
    if extract and result.status == "success":
        extracted = extract_document(result.pages)
        result.extracted_data = extracted.model_dump()
        result.validation_report = validate_invoice(extracted, filename).model_dump()
    return result

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
