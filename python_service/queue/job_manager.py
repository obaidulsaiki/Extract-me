import os
import uuid
import json
import logging
import sqlite3
import threading
from datetime import datetime, timezone
from typing import Optional, Dict, Any, List
from python_service.db.database import (
    get_db_connection,
    init_db,
    save_document_record,
    save_extraction_record,
    save_validation_record,
)
from python_service.parsers.pdf_parser import extract_pdf
from python_service.parsers.ocr_engine import extract_image_text
from python_service.parsers.spreadsheet_parser import extract_spreadsheet
from python_service.parsers.corrupted_handler import validate_file_integrity
from python_service.extraction.extractor import extract_invoice_data
from python_service.validation.engine import validate_invoice
from python_service.search.hybrid_search import index_document_vector

logger = logging.getLogger("job-manager")

def init_job_tables(db_path: Optional[str] = None):
    conn = get_db_connection(db_path)
    with conn:
        conn.execute("""
        CREATE TABLE IF NOT EXISTS background_jobs (
            id TEXT PRIMARY KEY,
            document_id TEXT NOT NULL,
            status TEXT NOT NULL,  -- QUEUED, PROCESSING, COMPLETED, FAILED
            progress REAL DEFAULT 0.0,
            error_message TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_job_status ON background_jobs(status);")
    conn.close()

def create_job(document_id: str, db_path: Optional[str] = None) -> str:
    job_id = f"job_{uuid.uuid4().hex[:12]}"
    now = datetime.now(timezone.utc).isoformat()
    conn = get_db_connection(db_path)
    with conn:
        conn.execute("""
        INSERT INTO background_jobs (id, document_id, status, progress, created_at, updated_at)
        VALUES (?, ?, 'QUEUED', 0.0, ?, ?)
        """, (job_id, document_id, now, now))
    conn.close()
    return job_id

def update_job_status(
    job_id: str,
    status: str,
    progress: float = 0.0,
    error: Optional[str] = None,
    db_path: Optional[str] = None
):
    now = datetime.now(timezone.utc).isoformat()
    conn = get_db_connection(db_path)
    with conn:
        conn.execute("""
        UPDATE background_jobs
        SET status = ?, progress = ?, error_message = ?, updated_at = ?
        WHERE id = ?
        """, (status, progress, error, now, job_id))
    conn.close()

def get_job_status(job_id: str, db_path: Optional[str] = None) -> Optional[Dict[str, Any]]:
    conn = get_db_connection(db_path)
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM background_jobs WHERE id = ?", (job_id,))
    row = cursor.fetchone()
    conn.close()
    return dict(row) if row else None

def process_document_job_sync(
    job_id: str,
    document_id: str,
    filename: str,
    content_bytes: bytes,
    db_path: Optional[str] = None
):
    """
    Executes full processing lifecycle: validation -> parsing -> extraction -> rule check -> indexing.
    Runs asynchronously in thread or worker.
    """
    update_job_status(job_id, "PROCESSING", 0.10, db_path=db_path)
    ext = os.path.splitext(filename)[1].lower()

    try:
        # 1. Integrity check
        is_valid, err_msg = validate_file_integrity(content_bytes, filename)
        if not is_valid:
            conn = get_db_connection(db_path)
            with conn:
                conn.execute("UPDATE documents SET status = 'FAILED', error_message = ? WHERE id = ?", (err_msg, document_id))
            conn.close()
            update_job_status(job_id, "FAILED", 1.0, error=err_msg, db_path=db_path)
            return

        update_job_status(job_id, "PROCESSING", 0.35, db_path=db_path)

        # 2. Ingestion & text extraction
        parse_res = None
        if ext == ".pdf":
            parse_res = extract_pdf(content_bytes, filename)
        elif ext in [".jpg", ".jpeg", ".png", ".tif", ".tiff"]:
            page = extract_image_text(content_bytes, filename)
            from python_service.schemas import DocumentParseResult
            parse_res = DocumentParseResult(
                filename=filename, file_type=ext, total_pages=1, text_length=len(page.text),
                status="success", pages=[page]
            )
        elif ext in [".xlsx", ".xls", ".csv"]:
            parse_res = extract_spreadsheet(content_bytes, filename)
        else:
            raise ValueError(f"Unsupported format: {ext}")

        if parse_res.status != "success":
            raise RuntimeError(parse_res.error or "Parser error")

        update_job_status(job_id, "PROCESSING", 0.65, db_path=db_path)

        # 3. AI Information Extraction
        combined_text = "\n\n".join([p.text for p in parse_res.pages if p.text])
        extracted_invoice = extract_invoice_data(combined_text)
        # Check if document was deleted while parsing
        conn_chk = get_db_connection(db_path)
        doc_exists = conn_chk.execute("SELECT 1 FROM documents WHERE id = ?", (document_id,)).fetchone()
        conn_chk.close()
        if not doc_exists:
            logger.info(f"Document {document_id} was deleted during processing. Aborting job {job_id}.")
            return

        save_extraction_record(document_id, extracted_invoice.model_dump(), db_path=db_path)

        update_job_status(job_id, "PROCESSING", 0.85, db_path=db_path)

        # 4. Mathematical & Business Validation
        val_report = validate_invoice(extracted_invoice, filename)
        save_validation_record(document_id, val_report.model_dump(), db_path=db_path)

        # 5. Hybrid Search Indexing
        index_document_vector(
            document_id=document_id,
            document_text=combined_text,
            metadata={
                "filename": filename,
                "file_type": ext,
                "supplier_name": extracted_invoice.supplier_name,
                "invoice_number": extracted_invoice.invoice_number,
                "total_amount": extracted_invoice.total_amount
            }
        )

        # 6. Update document state
        final_doc_status = "REVIEW_REQUIRED" if val_report.requires_manual_review else "COMPLETED"
        conn = get_db_connection(db_path)
        with conn:
            conn.execute(
                "UPDATE documents SET status = ?, raw_text = ?, total_pages = ?, updated_at = ? WHERE id = ?",
                (final_doc_status, combined_text, parse_res.total_pages, datetime.now(timezone.utc).isoformat(), document_id)
            )
        conn.close()

        update_job_status(job_id, "COMPLETED", 1.0, db_path=db_path)
        logger.info(f"Job {job_id} for document {document_id} completed successfully (status: {final_doc_status}).")

    except Exception as e:
        logger.error(f"Job {job_id} failed: {e}", exc_info=True)
        conn = get_db_connection(db_path)
        with conn:
            conn.execute("UPDATE documents SET status = 'FAILED', error_message = ? WHERE id = ?", (str(e), document_id))
        conn.close()
        update_job_status(job_id, "FAILED", 1.0, error=str(e), db_path=db_path)

def enqueue_document_job(
    document_id: str,
    filename: str,
    content_bytes: bytes,
    db_path: Optional[str] = None
) -> str:
    """Creates a background job record and spawns asynchronous worker thread."""
    init_job_tables(db_path)
    job_id = create_job(document_id, db_path=db_path)
    t = threading.Thread(
        target=process_document_job_sync,
        args=(job_id, document_id, filename, content_bytes, db_path),
        daemon=True
    )
    t.start()
    return job_id
