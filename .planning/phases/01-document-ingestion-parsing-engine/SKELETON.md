# Walking Skeleton — AI-Powered Document Intelligence System

**Phase:** 1
**Generated:** 2026-11-23

## Capability Proven End-to-End

A user can upload a business document (PDF, image, or spreadsheet) via the Next.js web application, which dispatches the file through the Next.js API route to the Python Document Processing microservice, extracting normalized text and tabular data into a structured JSON response.

## Architectural Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Web Framework & API Gateway | Next.js 15 App Router (TypeScript, Tailwind CSS) | Unifies UI and REST API endpoints under a single modern developer experience on port 3000 |
| Document Engine Microservice | Python 3.14 + FastAPI + Uvicorn (port 8000) | Native access to PyMuPDF, pdfplumber, openpyxl, pandas, Pillow, and local ML libraries |
| Service Communication | Internal HTTP REST with typed Pydantic / TypeScript contracts | Decouples web/dashboard from heavy computational parsing; works identically locally and in Docker |
| Local Database | SQLite (WAL mode) | Zero external installation required on Windows host; instant developer setup |
| Directory Layout | Root Next.js app (`app/`, `components/`, `lib/`) + `python_service/` microservice | Clear separation of concerns; easy containerization via multi-stage Dockerfiles |

## Stack Touched in Phase 1

- [ ] Project scaffold (Next.js 15, TypeScript, Tailwind CSS, Python virtual environment & FastAPI)
- [ ] Routing — Next.js `/api/health` and `/api/documents/upload` Route Handlers
- [ ] Microservice — Python `/health` and `/api/v1/parse` document processing endpoints
- [ ] UI — Clean drag-and-drop document upload page with live JSON inspection
- [ ] Deployment — Documented local startup runner (`npm run dev` and `python main.py`)

## Out of Scope (Deferred to Later Slices)

- Structured LLM invoice field extraction (deferred to Phase 2)
- Arithmetic integrity and cross-document validation rules (deferred to Phase 3)
- Persistent database storage and hybrid semantic search (deferred to Phase 4)
- Asynchronous job queue with Redis / BullMQ (deferred to Phase 5)
- Full production `docker-compose.yml` (deferred to Phase 8)

## Subsequent Slice Plan

Each later phase adds one vertical capability on top of this skeleton:
- Phase 2: AI Information Extraction (Ollama Qwen 2.5 3B structured entity extraction)
- Phase 3: Validation & Cross-Verification Engine (math validation and cross-file reconciliation)
- Phase 4: Database Persistence & Hybrid Search (SQLite/PostgreSQL + ChromaDB/pgvector)
- Phase 5: Backend REST API & Job Queue (asynchronous job processing & polling)
- Phase 6: Next.js Interactive Dashboard (side-by-side document inspection & error editing)
- Phase 7: Testing & Evaluation Benchmark Suite (synthetic dataset & accuracy metrics report)
- Phase 8: Production Packaging & Deployment (Docker Compose & evaluation walkthrough)
