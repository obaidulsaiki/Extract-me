<!-- GSD:project-start source:PROJECT.md -->

## Project

**AI-Powered Document Intelligence System**

An enterprise-grade, end-to-end AI-Powered Document Intelligence System that automates the ingestion, parsing, structured extraction, cross-validation, indexing, and semantic retrieval of business and financial documents (invoices, receipts, scanned PDFs, images, spreadsheets, and CSVs). It provides a full-featured REST API backend, an interactive Next.js web application for document upload, review, and manual correction, and an automated evaluation harness with benchmark metrics.

**Core Value:** Automated, high-accuracy extraction of structured financial data with deterministic math/cross-file validation and immediate deployability across both a zero-dependency local environment and a production-ready containerized stack.

### Constraints

- **Deployment**: Must run locally without requiring pre-installed Docker, PostgreSQL, or Redis services, while providing production Dockerfiles and `docker-compose.yml` for evaluators.
- **Extraction Accuracy**: Must output strictly valid JSON conforming to the schema without hallucinated amounts or invented line items.
- **Performance**: Asynchronous background job processing to prevent blocking web requests during OCR and LLM inference.
- **Python Compatibility**: Python 3.14 on Windows; must use verified compatible wheels (PyMuPDF, pdfplumber, openpyxl, pandas, chromadb, fastapi).

<!-- GSD:project-end -->

<!-- GSD:stack-start source:STACK.md -->

## Technology Stack

Technology stack not yet documented. Will populate after codebase mapping or first phase.
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->

## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->

## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->

## Project Skills

No project skills found. Add skills to any of: `.agents/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->

## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-fast` for a trivial task inline, with no subagents and no PLAN.md
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->

<!-- GSD:profile-start -->

## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
