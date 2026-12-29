import logging
import os
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from python_service.db.database import (
    get_db_connection,
    get_document_details,
    get_duplicate_candidates,
    index_text,
    record_reprocess_changes,
    save_extraction_record,
    save_validation_record,
    set_document_failed,
)
from python_service.extraction.extractor import extract_document
from python_service.extraction.schemas import ExtractedInvoice
from python_service.parsers.router import parse_file
from python_service.schemas import PageContent
from python_service.search.hybrid_search import index_document_vector
from python_service.storage import load_upload
from python_service.validation.engine import validate_invoice

logger = logging.getLogger("job-manager")

# A fixed number of workers keeps a large batch from exhausting memory or flooding the AI model
JOB_WORKERS = max(1, int(os.getenv("JOB_WORKERS", "2")))
_pool = ThreadPoolExecutor(max_workers=JOB_WORKERS, thread_name_prefix="job")
_write_lock = threading.Lock()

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

def validate_stored_document(document_id: str, extracted: ExtractedInvoice, filename: str, db_path: Optional[str] = None):
    """Validates an extraction that is already saved, comparing it with every other stored document."""
    others = [ExtractedInvoice(**c) for c in get_duplicate_candidates(document_id, db_path=db_path)]
    return validate_invoice(extracted, filename, existing_docs=others)

def extract_and_store(
    job_id: str,
    document_id: str,
    filename: str,
    pages: List[PageContent],
    db_path: Optional[str] = None
):
    """Runs extraction, validation and indexing on parsed pages and replaces the stored results."""
    extracted = extract_document(
        pages, progress=lambda done: update_job_status(job_id, "PROCESSING", round(0.35 + 0.5 * done, 2), db_path=db_path))
    text = "\n\n".join(p.text for p in pages if p.text)

    # One document is stored at a time, so two copies finishing together cannot miss each other
    with _write_lock:
        current = get_document_details(document_id, db_path=db_path)
        if not current:
            logger.info(f"Document {document_id} was deleted during processing. Aborting job {job_id}.")
            return
        save_extraction_record(document_id, extracted.model_dump(), db_path=db_path)
        record_reprocess_changes(document_id, current.get("extraction"), extracted.model_dump(), db_path=db_path)
        report = validate_stored_document(document_id, extracted, filename, db_path=db_path)
        save_validation_record(document_id, report.model_dump(), db_path=db_path)

        status = "REVIEW_REQUIRED" if report.requires_manual_review else "COMPLETED"
        conn = get_db_connection(db_path)
        with conn:
            conn.execute(
                "UPDATE documents SET status = ?, raw_text = ?, total_pages = ?, error_message = NULL, updated_at = ? WHERE id = ?",
                (status, text, len(pages), datetime.now(timezone.utc).isoformat(), document_id)
            )
        conn.close()

    index_text(document_id, f"{filename} {extracted.supplier_name or ''} {text}", db_path=db_path)
    index_document_vector(
        document_id=document_id,
        document_text=text,
        metadata={
            "filename": filename,
            "file_type": os.path.splitext(filename)[1].lower(),
            "supplier_name": extracted.supplier_name,
            "invoice_number": extracted.invoice_number,
            "total_amount": extracted.total_amount
        }
    )
    update_job_status(job_id, "COMPLETED", 1.0, db_path=db_path)
    logger.info(f"Job {job_id} for document {document_id} completed successfully (status: {status}).")

def _run(job_id: str, document_id: str, work, db_path: Optional[str]) -> None:
    """Runs a job and records any failure on both the job and its document."""
    try:
        update_job_status(job_id, "PROCESSING", 0.10, db_path=db_path)
        work()
    except Exception as e:
        # Expected problems with the file read cleanly; anything else keeps its traceback in the log
        logger.error(f"Job {job_id} failed: {e}", exc_info=not isinstance(e, ValueError))
        set_document_failed(document_id, str(e), db_path=db_path)
        update_job_status(job_id, "FAILED", 1.0, error=str(e), db_path=db_path)

def process_document_job_sync(
    job_id: str,
    document_id: str,
    filename: str,
    content_bytes: Optional[bytes] = None,
    db_path: Optional[str] = None
):
    """Runs the full lifecycle: integrity check, parsing, extraction, validation, indexing."""
    def work():
        content = content_bytes if content_bytes is not None else load_upload(document_id, db_path)
        if content is None:
            raise ValueError("The original file is no longer available. Please upload it again.")
        parsed = parse_file(content, filename)
        if parsed.status != "success":
            raise ValueError(parsed.error or "The file could not be read.")
        update_job_status(job_id, "PROCESSING", 0.35, db_path=db_path)
        extract_and_store(job_id, document_id, filename, parsed.pages, db_path)

    _run(job_id, document_id, work, db_path)

def enqueue_document_job(document_id: str, filename: str, db_path: Optional[str] = None) -> str:
    """Queues a document whose original file is already saved."""
    job_id = create_job(document_id, db_path=db_path)
    _pool.submit(process_document_job_sync, job_id, document_id, filename, None, db_path)
    return job_id

def enqueue_text_reprocess(document_id: str, filename: str, text: str, db_path: Optional[str] = None) -> str:
    """Reprocesses from saved text, for documents uploaded before original files were kept."""
    job_id = create_job(document_id, db_path=db_path)
    pages = [PageContent(page_number=1, text=text)]
    _pool.submit(_run, job_id, document_id, lambda: extract_and_store(job_id, document_id, filename, pages, db_path), db_path)
    return job_id

def resume_interrupted_jobs(db_path: Optional[str] = None) -> int:
    """Restarts jobs that were waiting or running when the service last stopped."""
    conn = get_db_connection(db_path)
    rows = conn.execute("""
        SELECT j.id, j.document_id, d.filename FROM background_jobs j
        JOIN documents d ON d.id = j.document_id
        WHERE j.status IN ('QUEUED', 'PROCESSING') ORDER BY j.created_at
    """).fetchall()
    conn.close()
    for row in rows:
        _pool.submit(process_document_job_sync, row["id"], row["document_id"], row["filename"], None, db_path)
    if rows:
        logger.info(f"Resumed {len(rows)} interrupted job(s).")
    return len(rows)

def pending_jobs(db_path: Optional[str] = None) -> int:
    conn = get_db_connection(db_path)
    count = conn.execute("SELECT COUNT(*) FROM background_jobs WHERE status IN ('QUEUED', 'PROCESSING')").fetchone()[0]
    conn.close()
    return count
