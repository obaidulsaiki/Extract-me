import os
import sqlite3
import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Optional, Dict, Any, List

logger = logging.getLogger("database")

DB_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "data")
os.makedirs(DB_DIR, exist_ok=True)
DEFAULT_DB_PATH = os.path.join(DB_DIR, "doc_intelligence.db")

def data_dir(db_path: Optional[str] = None) -> str:
    """Folder that holds the database and the uploaded originals."""
    return os.path.dirname(os.path.abspath(db_path or os.getenv("DATABASE_PATH", DEFAULT_DB_PATH)))

def get_db_connection(db_path: Optional[str] = None) -> sqlite3.Connection:
    path = db_path or os.getenv("DATABASE_PATH", DEFAULT_DB_PATH)
    conn = sqlite3.connect(path, timeout=30.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    # Enable Write-Ahead Logging (WAL) for high-concurrency read/write
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn

def init_db(db_path: Optional[str] = None):
    """Initializes relational tables for documents, extractions, validations, and audit logs."""
    conn = get_db_connection(db_path)
    with conn:
        conn.execute("""
        CREATE TABLE IF NOT EXISTS documents (
            id TEXT PRIMARY KEY,
            filename TEXT NOT NULL,
            file_type TEXT NOT NULL,
            file_size INTEGER NOT NULL,
            status TEXT NOT NULL,
            raw_text TEXT,
            total_pages INTEGER DEFAULT 1,
            error_message TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """)

        conn.execute("""
        CREATE TABLE IF NOT EXISTS document_extractions (
            id TEXT PRIMARY KEY,
            document_id TEXT NOT NULL,
            invoice_number TEXT,
            invoice_date TEXT,
            supplier_name TEXT,
            customer_name TEXT,
            currency TEXT DEFAULT 'USD',
            subtotal REAL,
            tax_amount REAL,
            total_amount REAL,
            line_items_json TEXT,
            confidence_scores_json TEXT,
            missing_fields_json TEXT,
            created_at TEXT NOT NULL,
            FOREIGN KEY (document_id) REFERENCES documents (id) ON DELETE CASCADE
        );
        """)

        conn.execute("""
        CREATE TABLE IF NOT EXISTS document_validations (
            id TEXT PRIMARY KEY,
            document_id TEXT NOT NULL,
            is_valid INTEGER NOT NULL,
            requires_manual_review INTEGER NOT NULL,
            error_tags_json TEXT,
            rules_report_json TEXT,
            created_at TEXT NOT NULL,
            FOREIGN KEY (document_id) REFERENCES documents (id) ON DELETE CASCADE
        );
        """)

        conn.execute("""
        CREATE TABLE IF NOT EXISTS audit_logs (
            id TEXT PRIMARY KEY,
            document_id TEXT NOT NULL,
            action TEXT NOT NULL,
            field_name TEXT,
            old_value TEXT,
            new_value TEXT,
            performed_by TEXT DEFAULT 'user',
            timestamp TEXT NOT NULL,
            FOREIGN KEY (document_id) REFERENCES documents (id) ON DELETE CASCADE
        );
        """)

        # Columns added after the first release
        existing = {r["name"] for r in conn.execute("PRAGMA table_info(document_extractions)")}
        for column, kind in (("extraction_method", "TEXT"), ("kind", "TEXT DEFAULT 'invoice'"), ("records_json", "TEXT"), ("notes_json", "TEXT")):
            if column not in existing:
                conn.execute(f"ALTER TABLE document_extractions ADD COLUMN {column} {kind}")

        conn.execute("CREATE VIRTUAL TABLE IF NOT EXISTS documents_fts USING fts5(document_id UNINDEXED, content, tokenize='porter unicode61');")
        conn.execute("""
        INSERT INTO documents_fts (document_id, content)
        SELECT d.id, d.filename || ' ' || COALESCE(e.supplier_name, '') || ' ' || COALESCE(d.raw_text, '')
        FROM documents d LEFT JOIN document_extractions e ON e.document_id = d.id
        WHERE d.id NOT IN (SELECT document_id FROM documents_fts)
        """)

        # Indexes for fast querying
        conn.execute("CREATE INDEX IF NOT EXISTS idx_ext_document ON document_extractions(document_id);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_val_document ON document_validations(document_id);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_document ON audit_logs(document_id);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_doc_created ON documents(created_at);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_doc_status ON documents(status);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_ext_supplier ON document_extractions(supplier_name);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_ext_inv_num ON document_extractions(invoice_number);")
    conn.close()
    logger.info(f"Relational SQLite database initialized at {db_path or DEFAULT_DB_PATH}")

def save_document_record(
    filename: str,
    file_type: str,
    file_size: int,
    status: str = "COMPLETED",
    raw_text: str = "",
    total_pages: int = 1,
    error_message: Optional[str] = None,
    db_path: Optional[str] = None
) -> str:
    doc_id = f"doc_{uuid.uuid4().hex[:12]}"
    now = datetime.now(timezone.utc).isoformat()
    conn = get_db_connection(db_path)
    with conn:
        conn.execute("""
        INSERT INTO documents (id, filename, file_type, file_size, status, raw_text, total_pages, error_message, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (doc_id, filename, file_type, file_size, status, raw_text, total_pages, error_message, now, now))
    conn.close()
    return doc_id

def save_extraction_record(
    document_id: str,
    extracted_data: Dict[str, Any],
    db_path: Optional[str] = None
) -> str:
    ext_id = f"ext_{uuid.uuid4().hex[:12]}"
    now = datetime.now(timezone.utc).isoformat()
    conn = get_db_connection(db_path)
    with conn:
        # One current extraction per document: reprocessing replaces the previous one
        conn.execute("DELETE FROM document_extractions WHERE document_id = ?", (document_id,))
        conn.execute("""
        INSERT INTO document_extractions (
            id, document_id, invoice_number, invoice_date, supplier_name,
            customer_name, currency, subtotal, tax_amount, total_amount,
            line_items_json, confidence_scores_json, missing_fields_json, created_at,
            extraction_method, kind, records_json, notes_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            ext_id,
            document_id,
            extracted_data.get("invoice_number"),
            extracted_data.get("invoice_date"),
            extracted_data.get("supplier_name"),
            extracted_data.get("customer_name"),
            extracted_data.get("currency"),
            extracted_data.get("subtotal"),
            extracted_data.get("tax_amount"),
            extracted_data.get("total_amount"),
            json.dumps(extracted_data.get("line_items", [])),
            json.dumps(extracted_data.get("confidence_scores", {})),
            json.dumps(extracted_data.get("missing_fields", [])),
            now,
            extracted_data.get("extraction_method"),
            extracted_data.get("kind", "invoice"),
            json.dumps(extracted_data.get("records", [])),
            json.dumps(extracted_data.get("notes", []))
        ))
    conn.close()
    return ext_id

def save_validation_record(
    document_id: str,
    validation_report: Dict[str, Any],
    db_path: Optional[str] = None
) -> str:
    val_id = f"val_{uuid.uuid4().hex[:12]}"
    now = datetime.now(timezone.utc).isoformat()
    conn = get_db_connection(db_path)
    with conn:
        conn.execute("DELETE FROM document_validations WHERE document_id = ?", (document_id,))
        conn.execute("""
        INSERT INTO document_validations (
            id, document_id, is_valid, requires_manual_review,
            error_tags_json, rules_report_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            val_id,
            document_id,
            1 if validation_report.get("is_valid", False) else 0,
            1 if validation_report.get("requires_manual_review", False) else 0,
            json.dumps(validation_report.get("error_tags", [])),
            json.dumps(validation_report.get("rules", [])),
            now
        ))
    conn.close()
    return val_id

def get_document_details(document_id: str, db_path: Optional[str] = None) -> Optional[Dict[str, Any]]:
    conn = get_db_connection(db_path)
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM documents WHERE id = ?", (document_id,))
    doc_row = cursor.fetchone()
    if not doc_row:
        conn.close()
        return None

    doc = dict(doc_row)

    cursor.execute("SELECT * FROM document_extractions WHERE document_id = ? ORDER BY created_at DESC LIMIT 1", (document_id,))
    ext_row = cursor.fetchone()
    if ext_row:
        ext = dict(ext_row)
        ext["line_items"] = json.loads(ext.get("line_items_json") or "[]")
        ext["confidence_scores"] = json.loads(ext.get("confidence_scores_json") or "{}")
        ext["missing_fields"] = json.loads(ext.get("missing_fields_json") or "[]")
        ext["records"] = json.loads(ext.get("records_json") or "[]")
        ext["notes"] = json.loads(ext.get("notes_json") or "[]")
        ext["kind"] = ext.get("kind") or "invoice"
        ext["extraction_method"] = ext.get("extraction_method") or "unknown"
        for column in [c for c in ext if c.endswith("_json")]:
            del ext[column]
        doc["extraction"] = ext
    else:
        doc["extraction"] = None

    cursor.execute("SELECT * FROM document_validations WHERE document_id = ? ORDER BY created_at DESC LIMIT 1", (document_id,))
    val_row = cursor.fetchone()
    if val_row:
        val = dict(val_row)
        val["error_tags"] = json.loads(val.get("error_tags_json") or "[]")
        val["rules"] = json.loads(val.get("rules_report_json") or "[]")
        del val["error_tags_json"], val["rules_report_json"]
        doc["validation"] = val
    else:
        doc["validation"] = None

    cursor.execute("SELECT * FROM audit_logs WHERE document_id = ? ORDER BY timestamp DESC", (document_id,))
    doc["audit_logs"] = [dict(r) for r in cursor.fetchall()]

    conn.close()
    return doc

SPREADSHEET_TYPES = (".xlsx", ".xls", ".csv")

def get_duplicate_candidates(document_id: str, db_path: Optional[str] = None) -> List[Dict[str, Any]]:
    """
    Invoices in other documents that could duplicate one in this document.
    Spreadsheets are only compared with spreadsheets: a ledger that lists an invoice
    is what reconciliation expects, not a duplicate of it.
    """
    conn = get_db_connection(db_path)
    marks = ",".join("?" * len(SPREADSHEET_TYPES))
    rows = conn.execute(f"""
        SELECT o.invoice_number, o.invoice_date, o.supplier_name, o.total_amount, o.records_json
        FROM document_extractions e
        JOIN documents d ON d.id = e.document_id
        JOIN document_extractions o ON o.document_id != e.document_id
            AND (o.invoice_number = e.invoice_number COLLATE NOCASE OR o.invoice_date = e.invoice_date
                 OR COALESCE(e.kind, 'invoice') != 'invoice' OR COALESCE(o.kind, 'invoice') != 'invoice')
        JOIN documents od ON od.id = o.document_id
        WHERE e.document_id = ?
            AND (d.file_type IN ({marks})) = (od.file_type IN ({marks}))
    """, (document_id, *SPREADSHEET_TYPES, *SPREADSHEET_TYPES)).fetchall()
    conn.close()
    fields = ("invoice_number", "invoice_date", "supplier_name", "total_amount")
    candidates: List[Dict[str, Any]] = []
    for row in rows:
        records = json.loads(row["records_json"] or "[]")
        candidates.extend({f: r.get(f) for f in fields} for r in (records or [dict(row)]))
    return candidates

def index_text(document_id: str, text: str, db_path: Optional[str] = None):
    """Replaces a document's full-text search entry."""
    conn = get_db_connection(db_path)
    with conn:
        conn.execute("DELETE FROM documents_fts WHERE document_id = ?", (document_id,))
        conn.execute("INSERT INTO documents_fts (document_id, content) VALUES (?, ?)", (document_id, text))
    conn.close()

def set_document_failed(document_id: str, message: str, db_path: Optional[str] = None):
    conn = get_db_connection(db_path)
    with conn:
        conn.execute("UPDATE documents SET status = 'FAILED', error_message = ?, updated_at = ? WHERE id = ?",
                     (message, datetime.now(timezone.utc).isoformat(), document_id))
    conn.close()

def record_reprocess_changes(document_id: str, before: Optional[Dict[str, Any]], after: Dict[str, Any], db_path: Optional[str] = None):
    """Audits fields that reprocessing changed, so replaced manual corrections stay traceable."""
    if not before:
        return
    now = datetime.now(timezone.utc).isoformat()
    fields = ["invoice_number", "invoice_date", "supplier_name", "customer_name", "currency", "subtotal", "tax_amount", "total_amount", "line_items"]
    rows = [
        (f"aud_{uuid.uuid4().hex[:12]}", document_id, "REPROCESS", f,
         json.dumps(before.get(f)) if f == "line_items" else str(before.get(f)),
         json.dumps(after.get(f)) if f == "line_items" else str(after.get(f)),
         "system", now)
        for f in fields if before.get(f) != after.get(f)
    ]
    conn = get_db_connection(db_path)
    with conn:
        conn.executemany("""
        INSERT INTO audit_logs (id, document_id, action, field_name, old_value, new_value, performed_by, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, rows)
    conn.close()
