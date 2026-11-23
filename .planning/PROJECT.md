# AI-Powered Document Intelligence System

## What This Is

An enterprise-grade, end-to-end AI-Powered Document Intelligence System that automates the ingestion, parsing, structured extraction, cross-validation, indexing, and semantic retrieval of business and financial documents (invoices, receipts, scanned PDFs, images, spreadsheets, and CSVs). It provides a full-featured REST API backend, an interactive Next.js web application for document upload, review, and manual correction, and an automated evaluation harness with benchmark metrics.

## Core Value

Automated, high-accuracy extraction of structured financial data with deterministic math/cross-file validation and immediate deployability across both a zero-dependency local environment and a production-ready containerized stack.

## Business Context

- **Customer**: Internal finance operations, accountants, and auditors processing thousands of invoices and spreadsheets daily.
- **Revenue model**: Enterprise cost savings through reduction of manual data entry errors and 100x acceleration of document processing throughput.
- **Success metric**: >90.0000% extraction field accuracy, 100% detection of arithmetic inconsistencies and duplicates, and sub-second semantic retrieval.
- **Strategy notes**: Built to satisfy all requirements of `Ai Engineer Task 1.3.pdf` within a 5-day milestone.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] **Multi-Format Processing (Task 1)**: Robust parser accepting PDF, JPG, PNG, TIFF, XLSX, XLS, and CSV files; native digital text extraction via PyMuPDF/pdfplumber; OCR for scanned pages/images; multi-sheet Excel handling; corrupted file error trapping.
- [ ] **Structured AI Extraction (Task 2)**: Strict extraction of invoice number, date, supplier, customer, subtotal, tax, total, currency, and line items into validated JSON using Ollama Qwen 2.5 3B with schema constraints and few-shot calibration without inventing values.
- [ ] **Validation & Cross-Verification Engine (Task 3)**: Deterministic business rules verifying `subtotal + tax == total`, `sum(line items) == subtotal`, missing fields, duplicate detection, and cross-document reconciliation (PDF vs PDF, PDF vs Excel).
- [ ] **REST API Service (Task 4)**: Asynchronous REST endpoints for document upload, job status tracking, extracted results, keyword/semantic search, manual field corrections, and failed-job reprocessing.
- [ ] **Database & Hybrid Search (Task 5)**: Relational schema for documents, metadata, extracted fields, validation flags, and audit history, paired with hybrid search (full-text search + semantic vector embeddings via ChromaDB / pgvector).
- [ ] **Next.js Web Interface (Task 6)**: Modern dashboard supporting drag-and-drop batch upload, real-time processing status, side-by-side document viewer and extraction inspector, inline error corrections, and document search.
- [ ] **Testing & Evaluation Suite (Task 7)**: Automated unit and integration test suite, synthetic benchmark dataset with ground truth labels, and an evaluation report measuring field-level accuracy, processing latency, and success/failure rates.
- [ ] **Dual-Tier Deployment**: Out-of-the-box local execution on Windows without Docker (SQLite + embedded ChromaDB) alongside a turnkey `docker-compose.yml` (PostgreSQL + pgvector + Redis + BullMQ) for one-click production deployment.

### Out of Scope

- **Model Weight Fine-Tuning (LoRA/SFT)**: High failure risk and training overhead within a 5-day deadline on Python 3.14; replaced with prompt calibration, few-shot examples, JSON schema enforcement, and post-validation repair loops.
- **Kubernetes / Helm Charts**: Over-engineering for prototype submission; Docker Compose provides sufficient multi-container orchestration.
- **Commercial Closed-Source OCR APIs**: Proprietary OCR SaaS (Google Document AI / AWS Textract) excluded in favor of self-contained local OCR and open models.

## Context

- Workspace contains `Ai Engineer Task 1.3.pdf` detailing a 7-task assignment with 9 explicit deliverables due in 5 days.
- Host environment is Windows 11 with Node v22.14, Python 3.14.7, and Ollama (with `qwen2.5:3b`).
- Docker is not installed on the host machine, making a dual-engine storage/queue design essential for immediate developer testing while ensuring production container readiness.

## Constraints

- **Deployment**: Must run locally without requiring pre-installed Docker, PostgreSQL, or Redis services, while providing production Dockerfiles and `docker-compose.yml` for evaluators.
- **Extraction Accuracy**: Must output strictly valid JSON conforming to the schema without hallucinated amounts or invented line items.
- **Performance**: Asynchronous background job processing to prevent blocking web requests during OCR and LLM inference.
- **Python Compatibility**: Python 3.14 on Windows; must use verified compatible wheels (PyMuPDF, pdfplumber, openpyxl, pandas, chromadb, fastapi).

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Hybrid Architecture (NestJS/Node.js API + Next.js UI + Python OCR/Parser Microservice) | Aligns directly with assignment suggestions: leverages Python ecosystem for document/OCR/data science and Node.js for high-concurrency API and Next.js frontend | — Pending |
| Dual-Tier Storage (SQLite + ChromaDB for local dev; PostgreSQL + pgvector for Docker) | Allows immediate local development without installing Docker/Postgres on Windows, while keeping production deployability intact | — Pending |
| Prompt & Schema Tuning over Model Fine-Tuning | Fine-tuning 3B model is high-risk in a 5-day window on Python 3.14; schema-constrained decoding and pipeline validation yield superior reliability | — Pending |
| Asynchronous Background Processing | Multi-page PDFs (~1000 pages) and OCR can take minutes; jobs must be queued and polled rather than blocking HTTP connections | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-11-23 after initialization*
