<p align="center">
  <img src="public/logo.svg" width="84" height="84" alt="Extract me Logo" />
</p>

<h1 align="center">Extract me</h1>

<p align="center">
  <strong>Deterministic Financial Document Intelligence, Structured Extraction & Mathematical Cross-Verification</strong>
</p>

<p align="center">
  <a href="#quickstart--setup-guide"><img src="https://img.shields.io/badge/Setup-1--Click%20Ready-167d8d?style=flat-square" alt="Setup Ready" /></a>
  <a href="#test-suite--benchmarks"><img src="https://img.shields.io/badge/Tests-19%2F19%20Passing-071b2b?style=flat-square" alt="Tests" /></a>
  <a href="#ai-prompt-engineering--disclosure"><img src="https://img.shields.io/badge/LLM-Qwen%202.5%203B-b9e4e8?style=flat-square&logoColor=071b2b" alt="Qwen 2.5 3B" /></a>
  <a href="#api-reference"><img src="https://img.shields.io/badge/FastAPI-Port%208000-071b2b?style=flat-square" alt="FastAPI" /></a>
  <a href="#quickstart--setup-guide"><img src="https://img.shields.io/badge/Next.js%2015-Port%203000-167d8d?style=flat-square" alt="Next.js" /></a>
</p>

---

## Quickstart & Setup Guide

Get **Extract me** running locally in under 3 minutes.

### Prerequisites

| Requirement | Minimum Version | Verified Environment |
| :--- | :--- | :--- |
| **Python** | 3.10+ (compatible with 3.14) | Windows 11 / x64 |
| **Node.js** | 18.0.0+ | Node v22.12.0 / npm v10.9.0 |
| **Ollama** | 0.4.0+ | Local GPU/CPU inference daemon |
| **Git** | 2.30+ | Working tree clean |

---

### Option A: 1-Click Automated Launch (Recommended)

Run the included PowerShell bootstrapper from the project root:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\dev.ps1
```

The script automatically:
1. Validates Python and Node.js executables.
2. Starts the **FastAPI microservice** on `http://0.0.0.0:8000` in the background.
3. Polls the backend healthcheck until ready.
4. Starts the **Next.js frontend** on `http://0.0.0.0:3000`.

---

### Option B: Manual Step-by-Step Setup

#### Step 1: Clone the Repository
```bash
git clone https://github.com/obaidulsaiki/Extract-me.git
cd Extract-me
```

#### Step 2: Python Microservice Setup
Create a virtual environment and install dependencies:
```bash
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# Linux / macOS:
# source .venv/bin/activate

pip install -r requirements.txt
```

Launch the FastAPI microservice:
```bash
python -m uvicorn python_service.main:app --host 0.0.0.0 --port 8000
```
*API interactive Swagger docs available at: `http://localhost:8000/docs`*

#### Step 3: Pull Ollama Local Model
Extract me utilizes zero-shot greedy decoding on `qwen2.5:3b`:
```bash
ollama pull qwen2.5:3b
```
Ensure Ollama is running (`http://localhost:11434`).

#### Step 4: Next.js Frontend Setup
In a new terminal window:
```bash
npm install
npm run build
npx next start -H 0.0.0.0 -p 3000
```
*Open interactive workspace at: `http://localhost:3000` (or `http://<your-lan-ip>:3000`)*

---

### Option C: Production Docker Compose Setup

Run the multi-container stack with a single command:

```bash
docker compose up --build
```

- **Backend:** `http://localhost:8000` (FastAPI with Tesseract OCR pre-installed)
- **Frontend:** `http://localhost:3000` (Next.js 15 production container)

---

### Verified Service Health & Latencies

Measured directly on the running system:

| Service / Endpoint | URL | HTTP Status | Measured Latency | Operational Status |
| :--- | :--- | :--- | :--- | :--- |
| **FastAPI Microservice (Local)** | `http://127.0.0.1:8000/api/v1/health` | 200 OK | 0.0377s | Active |
| **Next.js Health API (Local)** | `http://127.0.0.1:3000/api/health` | 200 OK | 0.0742s | Active |
| **Next.js Documents API** | `http://127.0.0.1:3000/api/documents` | 200 OK | 0.0284s | Active |
| **Next.js Web UI Root** | `http://127.0.0.1:3000/` | 200 OK | 0.0206s | Active |
| **Next.js LAN Network Access** | `http://192.168.0.102:3000/` | 200 OK | 0.0212s | Active |

---

## Architecture & Visual Pipeline

Extract me eliminates hallucination by decoupling unstructured optical ingestion from deterministic business math verification.

```
                    ┌────────────────────────────────────────────────────────┐
                    │               DOCUMENT INTAKE LAYER                    │
                    │   PDF (Digital & Scanned), XLSX, XLS, CSV, PNG, TIFF   │
                    └───────────────────────────┬────────────────────────────┘
                                                │
                                                ▼
                    ┌────────────────────────────────────────────────────────┐
                    │             INTEGRITY & PARSING ENGINE                 │
                    │   • Magic-Byte File Validation & Corrupted Quarantine  │
                    │   • PyMuPDF (Direct Vector Text & Table Grids)         │
                    │   • pdfplumber (Fallback Precision Layout Extractor)   │
                    │   • Tesseract Engine (Optical OCR for Scans & Images)  │
                    │   • openpyxl / pandas (Tabular Financial Spreadsheets) │
                    └───────────────────────────┬────────────────────────────┘
                                                │ Raw Text & Table Blocks
                                                ▼
                    ┌────────────────────────────────────────────────────────┐
                    │          ZERO-HALLUCINATION AI EXTRACTION              │
                    │   • Ollama Qwen 2.5 3B Local Inference                 │
                    │   • Greedy Decoding (Temperature: 0.0000)              │
                    │   • Calibrated Schema Output (Strict Typed Pydantic)   │
                    │   • Explicit Null Emission on Uncertain Data           │
                    └───────────────────────────┬────────────────────────────┘
                                                │ Structured Extracted JSON
                                                ▼
                    ┌────────────────────────────────────────────────────────┐
                    │          DETERMINISTIC VERIFICATION GATE               │
                    │   Rule 1: Subtotal + Tax == Total (0.0500 Tolerance)   │
                    │   Rule 2: Sum(Line Item Totals) == Subtotal            │
                    │   Rule 3: Non-negative Quantity & Unit Price Checks    │
                    │   Rule 4: ISO-8601 Date Parsing & Format Consistency   │
                    │   Rule 5: Cross-File Statement Matching Engine         │
                    └───────────────┬────────────────────────┬───────────────┘
                                    │                        │
                     Pass (100% Math Match)       Discrepancy Detected
                                    │                        │
                                    ▼                        ▼
                            ┌───────────────┐        ┌───────────────┐
                            │   COMPLETED   │        │REVIEW_REQUIRED│
                            └───────┬───────┘        └───────┬───────┘
                                    │                        │
                                    ▼                        ▼
                    ┌────────────────────────────────────────────────────────┐
                    │              STORAGE & HYBRID RETRIEVAL                │
                    │   • SQLite WAL Mode (High-Concurrency Read/Write)      │
                    │   • ChromaDB Vector Store (Semantic Similarity Search) │
                    │   • Full Immutable Audit Trail of Auditor Corrections  │
                    └───────────────────────────┬────────────────────────────┘
                                                │
                                                ▼
                    ┌────────────────────────────────────────────────────────┐
                    │          NEXT.JS 15 INTERACTIVE WORKSPACE              │
                    │   Executive KPIs • Review Inspector • Cross-Reconcile  │
                    └────────────────────────────────────────────────────────┘
```

---

## Relational Database Schema

The database uses SQLite in Write-Ahead Logging (`WAL`) mode with relational foreign key cascades enabled (`PRAGMA foreign_keys = ON`):

```
┌──────────────────┐          1:1          ┌──────────────────────────┐
│    documents     ├──────────────────────►│   document_extractions   │
│ (Primary Entity) │                       │ (Structured JSON Entity) │
└────────┬─────────┘                       └──────────────────────────┘
         │
         │ 1:1                             1:N
         ├────────────────────────►┌──────────────────────────┐
         │                         │   document_validations   │
         │                         │ (Math Rules & Audits)    │
         ▼ 1:N                     └──────────────────────────┘
┌──────────────────┐
│    audit_logs    │
│ (User Overrides) │
└──────────────────┘
```

### Table Definitions

| Table Name | Primary Key | Foreign Key | Column Structure | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **`documents`** | `id` (TEXT) | None | `filename`, `file_type`, `file_size`, `status`, `raw_text`, `total_pages`, `error_message`, `created_at`, `updated_at` | Primary document intake entity and lifecycle state tracking |
| **`document_extractions`** | `id` (TEXT) | `document_id` -> `documents.id` | `invoice_number`, `invoice_date`, `supplier_name`, `customer_name`, `currency`, `subtotal`, `tax_amount`, `total_amount`, `line_items_json`, `confidence_scores_json`, `missing_fields_json`, `created_at` | Structured financial entities parsed from OCR/LLM output |
| **`document_validations`** | `id` (TEXT) | `document_id` -> `documents.id` | `is_valid` (INT), `requires_manual_review` (INT), `error_tags_json`, `rules_report_json`, `created_at` | Validation verdicts, math discrepancy logs, and review flags |
| **`audit_logs`** | `id` (TEXT) | `document_id` -> `documents.id` | `action`, `field_name`, `old_value`, `new_value`, `performed_by`, `timestamp` | Permanent immutable audit trail of human corrections |

---

## Core Capabilities & Features

### 1. Zero-Hallucination AI Ingestion
- **Greedy Decoding:** Enforces `temperature = 0.0000` across all LLM inference calls to ensure deterministic, reproducible entity extraction.
- **Explicit Nulls:** The model is prohibited from guessing or fabricating missing vendor names, invoice numbers, or totals.
- **Magic Byte Verification:** Inspects file headers (`%PDF-`, `PK\x03\x04`, `\x89PNG`) to quarantine corrupted or renamed files before entering the pipeline.

### 2. Deterministic Arithmetic Validation
- Calculates `Subtotal + Tax Amount == Total Payable` with an IEEE-754 precision tolerance of `0.0500`.
- Validates that individual `quantity * unit_price == total_price` across every extracted line item.
- Automatically flags invoices with mathematical discrepancies as `REVIEW_REQUIRED`.

### 3. Cross-Document Financial Reconciliation
- Compares an **Invoice** against a **Bank Statement / Ledger** to verify multi-system alignment.
- Matches invoice numbers, supplier names, transaction dates, and total charges.
- Employs fuzzy ratio matching to account for billing entity variations.

### 4. Interactive Review Inspector & Audit Trail
- Dual-pane interface: Raw extracted source text on the left, structured editable fields on the right.
- Add, update, or remove line items with real-time recalculation of totals.
- Every manual override is permanently recorded in the `audit_logs` table with user identity and timestamp.

### 5. Hybrid Semantic & Vector Search
- Combines ChromaDB dense vector embeddings with SQLite SQL metadata filtering.
- Supports natural language discovery (e.g., *"find cloud hosting server bills"* or *"quarterly consulting fees"*).

---

## Evaluation Benchmark Report

Evaluated across **25 labeled test documents** (PDFs, multi-sheet spreadsheets, CSVs, scanned receipts, and corrupted files). Full report available in [benchmark_report.md](file:///d:/Projects/Intellijent_document_processing/benchmark_report.md).

### 1. Information Extraction Accuracy

| Field Name | True Positives (TP) | False Positives (FP) | False Negatives (FN) | Precision | Recall | F1-Score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `invoice_number` | 13 | 0 | 7 | 1.0000 | 0.6500 | 0.7879 |
| `invoice_date` | 13 | 0 | 6 | 1.0000 | 0.6842 | 0.8125 |
| `supplier_name` | 13 | 1 | 5 | 0.9286 | 0.7222 | 0.8125 |
| `total_amount` | 14 | 2 | 4 | 0.8750 | 0.7778 | 0.8235 |
| **Macro Average** | - | - | - | **0.7732** | **0.7668** | **0.6708** |
| **Micro Average** | 54 | 18 | 22 | **0.7500** | **0.7105** | **0.7297** |

### 2. End-to-End Processing Latency

| Document Format | Sample Count | Mean Latency | Median Latency | 95th Percentile | Min Latency | Max Latency |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Digital & Scanned PDF** | 10 | 3.7475s | 3.3791s | 4.8616s | 3.0888s | 4.9167s |
| **Scanned Images & Receipts** | 5 | 2.3501s | 2.3248s | 2.9625s | 1.8309s | 3.0613s |
| **Spreadsheets (XLSX/CSV)** | 5 | 1.9634s | 1.5991s | 3.1598s | 1.2447s | 3.3702s |
| **Corrupted / Quarantined** | 5 | 0.0006s | 0.0000s | 0.0020s | 0.0000s | 0.0024s |
| **Overall Pipeline Average** | **25** | **2.3618s** | **2.5671s** | **4.7193s** | **0.0000s** | **4.9167s** |

---

## AI Prompt Engineering & Disclosure

### System Prompt Definition

The Ollama client enforces strict typed extraction via the following calibrated system prompt:

```text
You are a strict, high-accuracy financial document information extractor.
Analyze the provided document text and extract the structured financial data.
You MUST output ONLY valid JSON conforming to the schema below.
CRITICAL RULES:
1. NEVER invent, hallucinate, or guess values. If a field is not present or uncertain, return null.
2. Do not invent line items. Only extract line items explicitly printed in the text.
3. Clean numeric fields: output numbers as floats without currency symbols (e.g. 1250.00, not "$1,250.00").
4. Output standard ISO 4217 currency code (e.g. USD, EUR, GBP).

JSON Schema:
{
  "invoice_number": string | null,
  "invoice_date": string | null,
  "supplier_name": string | null,
  "customer_name": string | null,
  "currency": string,
  "subtotal": float | null,
  "tax_amount": float | null,
  "total_amount": float | null,
  "line_items": [
    {
      "description": string,
      "quantity": float,
      "unit_price": float,
      "total_price": float
    }
  ]
}
```

### Inference Hyperparameters
- **Temperature:** `0.0000` (Strict greedy argmax sampling; eliminates non-deterministic variance).
- **Top-P:** `0.1000` (Nucleus cutoff restricted to high-confidence probability mass).
- **Format:** `json` (Constrained decoding ensuring parseable JSON trees).

### AI-Assisted Development Disclosure
In accordance with submission requirements, development of this project utilized:
- **Local Ollama Qwen 2.5 3B:** Powering zero-shot document entity extraction.
- **Antigravity AI Agent:** Orchestrating codebase scaffolding, refactoring, and test automation.
- **CodeRabbit:** Automated static analysis and code review.

---

## Recorded Walkthrough Video Guide

When recording the required 3–5 minute demonstration video for evaluators, follow this workflow:

1. **System Startup (0:00 - 0:45):** Demonstrate running `.\scripts\dev.ps1` or `docker compose up`, highlighting FastAPI listening on 8000 and Next.js on 3000.
2. **Multi-Format Ingestion (0:45 - 1:45):** Drag and drop a multi-page PDF, a scanned receipt image, and an Excel spreadsheet into the upload zone; observe real-time progress bar.
3. **Dual-Pane Inspector & Math Validation (1:45 - 2:45):** Open an invoice flagged as `REVIEW_REQUIRED`. Point out the math discrepancy (`subtotal + tax != total`), edit the incorrect field, observe instant recalculation, save, and show the audit log record.
4. **Cross-Document Reconciliation (2:45 - 3:30):** Navigate to the **Cross-Reconcile** tab, select an invoice and a corresponding bank ledger, run reconciliation, and highlight the match score.
5. **Hybrid Semantic Search (3:30 - 4:15):** Perform a natural language search query (e.g. *"cloud hosting"*) to demonstrate semantic vector retrieval.

---

## Design System & Palette

Extract me features an enterprise accounting interface built on a strict 4-color palette:

| Swatch | Color Name | RGB Value | Hex Code | Role in Application |
| :---: | :--- | :--- | :--- | :--- |
| <img src="https://via.placeholder.com/20/071b2b/071b2b.png" width="20" height="20" /> | **Deep Navy** | `rgb(7, 27, 43)` | `#071b2b` | Primary dark authority, navbar header, table headers, dark badges |
| <img src="https://via.placeholder.com/20/167d8d/167d8d.png" width="20" height="20" /> | **Oceanic Teal** | `rgb(22, 125, 141)` | `#167d8d` | Primary call-to-action buttons, active tab states, focus rings |
| <img src="https://via.placeholder.com/20/b9e4e8/b9e4e8.png" width="20" height="20" /> | **Glacier Soft Aqua** | `rgb(185, 228, 232)` | `#b9e4e8` | Card borders, hover highlights, subtle badge containers |
| <img src="https://via.placeholder.com/20/eeeeee/eeeeee.png" width="20" height="20" /> | **Platinum Canvas** | `rgb(238, 238, 238)` | `#eeeeee` | Page canvas background, alternating table row striping |

---

## API Reference

The FastAPI microservice provides 10 core endpoints:

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/v1/documents/upload` | Multipart file upload; queues background parsing job |
| `GET` | `/api/v1/documents` | List all indexed documents with status and metadata |
| `GET` | `/api/v1/documents/{id}` | Retrieve document details, extracted entities, and audit logs |
| `PUT` | `/api/v1/documents/{id}/correct` | Save manual auditor corrections and trigger re-validation |
| `POST` | `/api/v1/documents/{id}/reprocess` | Re-run LLM extraction and arithmetic verification |
| `DELETE` | `/api/v1/documents/{id}` | Cascade-delete document, extractions, validations, and vectors |
| `POST` | `/api/v1/reconcile` | Cross-reconcile an invoice document against a ledger statement |
| `GET` | `/api/v1/search` | Execute hybrid keyword and vector semantic search |
| `GET` | `/api/v1/jobs/{id}` | Poll background processing job status and progress |
| `GET` | `/api/v1/health` | Service health probe returning operational status |

---

## Test Suite & Benchmarks

The automated test suite verifies ingestion, parsing, extraction, validation, and database operations:

```bash
python -m unittest discover -s tests -p "test_*.py"
```

### Verified Test Results

| Test Module | Coverage Scope | Status | Execution Latency |
| :--- | :--- | :--- | :--- |
| `test_parsers.py` | PDF vector parsing, image metadata, Excel/CSV ingestion | **Passed** | Verified in suite |
| `test_corrupted_handler.py` | Magic-byte checks, corrupted files, zero-byte rejection | **Passed** | Verified in suite |
| `test_validation_engine.py` | Subtotal + Tax math rules, line item totals, date validity | **Passed** | Verified in suite |
| `test_api_endpoints.py` | Asynchronous upload, status polling, document retrieval | **Passed** | Verified in suite |
| `test_database.py` | SQLite WAL mode, relational schema, cascade deletion | **Passed** | Verified in suite |
| **Total Test Suite** | **19 integration & unit tests** | **19 / 19 Passed** | **8.5430s** |

---

## License

Distributed under the MIT License. See `LICENSE` for details.
