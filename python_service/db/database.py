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

        # Indexes for fast querying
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
        conn.execute("""
        INSERT INTO document_extractions (
            id, document_id, invoice_number, invoice_date, supplier_name,
            customer_name, currency, subtotal, tax_amount, total_amount,
            line_items_json, confidence_scores_json, missing_fields_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            ext_id,
            document_id,
            extracted_data.get("invoice_number"),
            extracted_data.get("invoice_date"),
            extracted_data.get("supplier_name"),
            extracted_data.get("customer_name"),
            extracted_data.get("currency", "USD"),
            extracted_data.get("subtotal"),
            extracted_data.get("tax_amount"),
            extracted_data.get("total_amount"),
            json.dumps(extracted_data.get("line_items", [])),
            json.dumps(extracted_data.get("confidence_scores", {})),
            json.dumps(extracted_data.get("missing_fields", [])),
            now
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

    cursor.execute("SELECT * FROM document_extractions WHERE document_id = ?", (document_id,))
    ext_row = cursor.fetchone()
    if ext_row:
        ext = dict(ext_row)
        ext["line_items"] = json.loads(ext.get("line_items_json") or "[]")
        ext["confidence_scores"] = json.loads(ext.get("confidence_scores_json") or "{}")
        ext["missing_fields"] = json.loads(ext.get("missing_fields_json") or "[]")
        doc["extraction"] = ext
    else:
        doc["extraction"] = None

    cursor.execute("SELECT * FROM document_validations WHERE document_id = ?", (document_id,))
    val_row = cursor.fetchone()
    if val_row:
        val = dict(val_row)
        val["error_tags"] = json.loads(val.get("error_tags_json") or "[]")
        val["rules"] = json.loads(val.get("rules_report_json") or "[]")
        doc["validation"] = val
    else:
        doc["validation"] = None

    cursor.execute("SELECT * FROM audit_logs WHERE document_id = ? ORDER BY timestamp DESC", (document_id,))
    doc["audit_logs"] = [dict(r) for r in cursor.fetchall()]

    conn.close()
    return doc
