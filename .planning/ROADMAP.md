# Roadmap: AI-Powered Document Intelligence System

## Overview

Build and deliver an enterprise-grade AI-Powered Document Intelligence System within 5 days, capable of ingesting diverse financial documents (PDF, JPG, PNG, TIFF, XLSX, CSV), extracting structured invoice/receipt data via Ollama Qwen 2.5 3B with schema constraints, running deterministic mathematical and cross-file validation, indexing via hybrid search (keyword + semantic vector search), providing an interactive Next.js web interface, and evaluating performance on a benchmark dataset.

## Phases

- [x] **Phase 1: Document Ingestion & Parsing Engine** - Multi-format file ingestion (PDF, images, spreadsheets) with digital extraction, OCR fallback, and corruption resilience.
- [x] **Phase 2: AI Information Extraction Pipeline** - Schema-constrained structured entity extraction (invoice metadata, amounts, line items) via Ollama without hallucinated data.
- [x] **Phase 3: Validation & Cross-Verification Engine** - Arithmetic consistency checks, missing fields detection, duplicate detection, and cross-file reconciliation (PDF vs PDF, PDF vs Excel).
- [x] **Phase 4: Database Architecture & Hybrid Search** - Relational data models (SQLite/PostgreSQL) and hybrid search (keyword full-text + ChromaDB/pgvector semantic embeddings).
- [x] **Phase 5: Backend REST API & Job Queue** - Asynchronous REST API endpoints for document uploads, background processing, search, manual corrections, and retries.
- [x] **Phase 6: Next.js Interactive Dashboard** - Modern web UI for drag-and-drop batch uploads, live queue status, side-by-side document review, inline error correction, and search.
- [x] **Phase 7: Testing & Evaluation Benchmark Suite** - Automated test suite, synthetic labeled invoice/spreadsheet dataset, and evaluation report measuring precision, recall, F1, and latency.
- [x] **Phase 8: Production Packaging & Deployment** - Dual deployment support: zero-install local dev runner on Windows alongside turnkey `docker-compose.yml`, architecture diagrams, and setup documentation.

## Phase Details

### Phase 1: Document Ingestion & Parsing Engine
**Goal**: Design and implement a robust document ingestion service accepting multiple file formats (PDF, JPG, PNG, TIFF, XLSX, XLS, CSV), extracting digital text via PyMuPDF/pdfplumber, running OCR on scanned pages, parsing multi-sheet spreadsheets, and handling corrupted files cleanly.
**Mode:** mvp
**Depends on**: Nothing (first phase)
**Requirements**: DOC-01, DOC-02, DOC-03, DOC-04, DOC-05
**Success Criteria**:
  1. System accepts PDF, JPG, PNG, TIFF, XLSX, XLS, and CSV and normalizes them into structured text and tabular representations.
  2. Multi-page digital PDFs extract fast without invoking OCR; scanned documents automatically trigger OCR.
  3. Multi-sheet Excel and CSV files parse cleanly with preserved header schemas.
  4. Corrupted or invalid files are trapped gracefully with informative error messages.
**Plans**: TBD

Plans:
- [x] 01-01: Implement file intake validator and digital PDF extractor (PyMuPDF / pdfplumber)
- [x] 01-02: Implement OCR fallback pipeline for scanned PDFs and image formats (JPG/PNG/TIFF)
- [x] 01-03: Implement spreadsheet parser (openpyxl/pandas) for multi-sheet workbooks and CSVs

### Phase 2: AI Information Extraction Pipeline
**Goal**: Implement the structured extraction pipeline using local Ollama (Qwen 2.5 3B) with strict JSON schema enforcement, prompt calibration, and confidence scoring across standard invoice fields.
**Mode:** mvp
**Depends on**: Phase 1
**Requirements**: EXT-01, EXT-02, EXT-03, EXT-04, EXT-05
**Success Criteria**:
  1. System extracts invoice number, date, supplier, customer, currency, subtotal, tax, and total into structured JSON.
  2. Tabular line items (description, quantity, unit price, total) extract accurately into a structured array.
  3. System never invents or hallucinates missing values, assigning confidence scores and marking missing fields.
**Plans**: TBD

Plans:
- [x] 02-01: Define Pydantic extraction schema and Ollama JSON-mode prompt templates
- [x] 02-02: Implement line-item table parsing and few-shot calibration for Qwen 2.5 3B
- [x] 02-03: Implement post-extraction confidence scoring and schema verification

### Phase 3: Validation & Cross-Verification Engine
**Goal**: Build a deterministic rule-based validation engine that verifies calculation accuracy, flags anomalies, detects duplicate documents, and reconciles data across documents.
**Mode:** mvp
**Depends on**: Phase 2
**Requirements**: VAL-01, VAL-02, VAL-03, VAL-04, VAL-05, VAL-06
**Success Criteria**:
  1. System verifies `subtotal + tax == total` and `sum(line items) == subtotal`, flagging discrepancies.
  2. System detects missing mandatory fields and marks records for manual review.
  3. Duplicate invoices are detected by hashing and metadata matching.
  4. Cross-document validation accurately cross-checks PDF invoices against PDF receipts and Excel registers.
**Plans**: Complete

Plans:
- [x] 03-01: Implement arithmetic integrity and missing field validation rules
- [x] 03-02: Implement duplicate invoice detection engine
- [x] 03-03: Implement cross-document reconciliation (PDF-to-PDF and PDF-to-Excel)

### Phase 4: Database Architecture & Hybrid Search
**Goal**: Establish dual-tier relational database schemas for documents, results, and audit logs, combined with full-text search and vector semantic search.
**Mode:** mvp
**Depends on**: Phase 3
**Requirements**: DB-01, DB-02, DB-03, DB-04
**Success Criteria**:
  1. Relational schema stores document metadata, parsed text, structured results, validation flags, and edit history.
  2. SQLite (WAL mode) runs natively for local development; PostgreSQL schema is ready for production.
  3. Hybrid search returns relevant documents via keyword filtering and vector semantic similarity.
**Plans**: Complete

Plans:
- [x] 04-01: Define relational database models and migration scripts (SQLite & PostgreSQL)
- [x] 04-02: Implement full-text keyword indexing and search queries
- [x] 04-03: Implement vector embedding pipeline and semantic search (embedded ChromaDB / pgvector)

### Phase 5: Backend REST API & Job Queue
**Goal**: Develop RESTful API endpoints for asynchronous document processing, status tracking, data retrieval, manual correction, and failed-job retries.
**Mode:** mvp
**Depends on**: Phase 4
**Requirements**: API-01, API-02, API-03, API-04, API-05
**Success Criteria**:
  1. File uploads return a job ID immediately and process asynchronously without request timeouts.
  2. Clients can poll job status (`QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`).
  3. REST endpoints allow inspecting extracted results, submitting manual corrections, and retrying failed jobs.
**Plans**: Complete

Plans:
- [x] 05-01: Implement REST API server, upload handling, and file storage
- [x] 05-02: Implement asynchronous background job queue and status tracking
- [x] 05-03: Implement result retrieval, manual correction, and reprocessing endpoints

### Phase 6: Next.js Interactive Dashboard
**Goal**: Build a responsive Next.js web application for batch document upload, progress tracking, side-by-side document inspection, error correction, and search.
**Mode:** mvp
**Depends on**: Phase 5
**Requirements**: UI-01, UI-02, UI-03, UI-04, UI-05
**Success Criteria**:
  1. Users can drag and drop multiple documents and monitor real-time processing status.
  2. Users can view the original document alongside extracted fields with validation flags highlighted.
  3. Users can correct values inline, save changes, and search documents by keyword or semantic query.
**Plans**: Complete

Plans:
- [x] 06-01: Set up Next.js app with Tailwind CSS and layout components
- [x] 06-02: Build multi-file upload zone and processing queue monitor
- [x] 06-03: Build side-by-side document inspector with inline correction and validation alerts
- [x] 06-04: Build hybrid search and filtering interface

### Phase 7: Testing & Evaluation Benchmark Suite
**Goal**: Develop automated unit and integration tests, generate a synthetic labeled benchmark dataset with ground truth, and produce a verified evaluation report with quantitative metrics.
**Mode:** mvp
**Depends on**: Phase 6
**Requirements**: TST-01, TST-02, TST-03
**Success Criteria**:
  1. Automated tests verify parsers, extraction, validation rules, API routes, and error handling.
  2. Synthetic dataset contains labeled invoices, receipts, and spreadsheets with intentional errors/edge cases.
  3. Evaluation benchmark script outputs precision, recall, F1-score, processing latency, and success rates.
**Plans**: Complete

Plans:
- [x] 07-01: Write unit and integration test suite across backend and worker
- [x] 07-02: Generate synthetic labeled test dataset and ground truth annotations
- [x] 07-03: Build evaluation runner script and generate quantitative accuracy/latency report

### Phase 8: Production Packaging & Deployment
**Goal**: Package the entire system into a production-ready `docker-compose.yml`, provide a one-command local runner for Windows, and complete all assignment documentation and architecture diagrams.
**Mode:** mvp
**Depends on**: Phase 7
**Requirements**: DEP-01, DEP-02
**Success Criteria**:
  1. `docker compose up --build` spins up Next.js, API backend, Python worker, Postgres/pgvector, and Redis.
  2. Local runner script allows running the whole system without Docker on Windows.
  3. README provides clear setup instructions, architecture diagram, database schema, and walkthrough guide.
**Plans**: Complete

Plans:
- [x] 08-01: Create Dockerfiles and production `docker-compose.yml`
- [x] 08-02: Create local developer bootstrap scripts and environment configuration
- [x] 08-03: Author architecture diagrams, README setup guide, and submission deliverables

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Document Ingestion & Parsing Engine | 3/3 | Complete | 2026-11-23 |
| 2. AI Information Extraction Pipeline | 3/3 | Complete | 2026-11-23 |
| 3. Validation & Cross-Verification Engine | 3/3 | Complete | 2026-11-23 |
| 4. Database Architecture & Hybrid Search | 3/3 | Complete | 2026-11-23 |
| 5. Backend REST API & Job Queue | 3/3 | Complete | 2026-11-23 |
| 6. Next.js Interactive Dashboard | 4/4 | Complete | 2026-11-23 |
| 7. Testing & Evaluation Benchmark Suite | 3/3 | Complete | 2026-11-23 |
| 8. Production Packaging & Deployment | 3/3 | Complete | 2026-11-23 |
