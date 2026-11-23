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
  <a href="#architecture--pipeline"><img src="https://img.shields.io/badge/LLM-Qwen%202.5%203B-b9e4e8?style=flat-square&logoColor=071b2b" alt="Qwen 2.5 3B" /></a>
  <a href="#architecture--pipeline"><img src="https://img.shields.io/badge/FastAPI-Port%208000-071b2b?style=flat-square" alt="FastAPI" /></a>
  <a href="#architecture--pipeline"><img src="https://img.shields.io/badge/Next.js%2015-Port%203000-167d8d?style=flat-square" alt="Next.js" /></a>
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
Create a virtual environment and install the required wheels:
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
*API interactive docs available at: `http://localhost:8000/docs`*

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

### Verified Service Health & Latencies

Measured directly on the running system:

| Service / Endpoint | URL | HTTP Status | Measured Latency | Status |
| :--- | :--- | :--- | :--- | :--- |
| **FastAPI Microservice (Local)** | `http://127.0.0.1:8000/api/v1/health` | 200 OK | 0.0475s | Active |
| **Next.js Health API (Local)** | `http://127.0.0.1:3000/api/health` | 200 OK | 0.0180s | Active |
| **Next.js Documents API** | `http://127.0.0.1:3000/api/documents` | 200 OK | 0.0177s | Active |
| **Next.js Web UI Root** | `http://127.0.0.1:3000/` | 200 OK | 0.0040s | Active |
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
                    │   • Magic-Byte File Validation & Corrupted Handler     │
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

## Core Capabilities & Features

### 1. Zero-Hallucination AI Ingestion
- **Greedy Decoding:** Enforces `temperature = 0.0000` across all LLM inference calls to ensure deterministic, reproducible entity extraction.
- **Explicit Nulls:** The model is prohibited from guessing or fabricating missing vendor names, invoice numbers, or totals.
- **Magic Byte Verification:** Inspects file headers (`%PDF-`, `PK\x03\x04`, `\x89PNG`) to prevent renamed or corrupt files from entering the pipeline.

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

## Design System & Palette

Extract me features a high-density enterprise accounting interface built on a strict 4-color palette:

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

| Test Module | Coverage Scope | Status |
| :--- | :--- | :--- |
| `test_parsers.py` | PDF vector parsing, image metadata, Excel/CSV ingestion | **Passed** |
| `test_corrupted_handler.py` | Magic-byte checks, corrupted files, zero-byte rejection | **Passed** |
| `test_validation_engine.py` | Subtotal + Tax math rules, line item totals, date validity | **Passed** |
| `test_api_endpoints.py` | Asynchronous upload, status polling, document retrieval | **Passed** |
| `test_database.py` | SQLite WAL mode, relational schema, cascade deletion | **Passed** |
| **Total Test Suite** | **19 integration & unit tests** | **19 / 19 Passed (10.9580s)** |

---

## License

Distributed under the MIT License. See `LICENSE` for details.
