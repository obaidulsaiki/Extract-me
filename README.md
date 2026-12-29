<p align="center">
  <img src="public/logo.svg" width="84" height="84" alt="Extract me logo" />
</p>

<h1 align="center">Extract me</h1>

<p align="center">
  Reads invoices, receipts and ledgers, checks the numbers, and reconciles them against each other.<br />
  Runs entirely on your own hardware with a local AI model.
</p>

<p align="center">
  <img src="docs/screenshots/review.png" width="900" alt="Review screen: the original invoice on the left, the extracted fields on the right, and a warning that subtotal plus tax does not equal the total" />
</p>

## What it does

- **Reads** PDF (digital and scanned), JPG, PNG, TIFF, XLSX, XLS and CSV, many files at a time.
- **Extracts** invoice number, date, supplier, customer, currency, subtotal, tax, total and line items. A value is only kept if it is actually printed in the document; anything else stays empty.
- **Splits** a long PDF holding many invoices, and reads ledgers row by row.
- **Checks** missing fields, arithmetic, line items, unclear dates and duplicates, and sends doubtful documents to a person.
- **Reconciles** an invoice, or a whole batch, against a ledger or statement.
- **Finds** documents by supplier, number or plain words, and exports everything to CSV.
- **Records** every correction and approval with the name of the person who made it.

## Screenshots

These show the running app with the made-up sample documents from `benchmark_data`. The picture at the top is the review screen, where a wrong total was caught.

**Documents:** every file with its supplier, total and status, and the reason when it needs a person.

<img src="docs/screenshots/documents.png" width="900" alt="Documents screen: a list of processed invoices with totals, where some are marked Needs review for a wrong total, a duplicate or a missing supplier" />

**Reconcile:** an invoice compared with a ledger that has a different total.

<img src="docs/screenshots/reconcile.png" width="900" alt="Reconcile screen: invoice INV-2026-002 is 3,630.00 in the PDF but 4,000.00 in the ledger" />

**On a phone**

<img src="docs/screenshots/mobile.png" width="280" alt="Documents screen on a phone" />

## Run it on your computer

You need Python 3.10+, Node.js 22.6+ and [Ollama](https://ollama.com). For scans, also install [Tesseract](https://tesseract-ocr.github.io/tessdoc/Installation.html). Without it, Windows' built-in reader is used, which is much less accurate.

```bash
git clone https://github.com/obaidulsaiki/Extract-me.git
cd Extract-me
pip install -r requirements.txt
npm install
ollama pull qwen2.5:3b
```

Then start both servers:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\dev.ps1
```

On Linux and macOS use `bash scripts/start.sh`. Open <http://localhost:3000>. This development mode has no password and only listens on your own computer.

## Deploy it

```bash
cp .env.example .env      # then set APP_PASSWORD and BACKEND_API_KEY
docker compose up --build -d
```

This starts the website on port 3000, the processing service, and Ollama, and downloads the model on first start. Put a proxy with HTTPS (Caddy, nginx, Traefik) in front before opening it to the internet.

| Concern | How it is handled |
| :--- | :--- |
| Sign-in | One team password and a signed, HTTP-only session cookie. A production server without `APP_PASSWORD` refuses to serve anything. |
| Service access | The processing service needs an API key and is not published outside the Docker network. |
| Uploads | File types and content signatures are checked, size is limited (`MAX_UPLOAD_MB`, default 100), and files are streamed. |
| Restarts | Jobs that were waiting or running continue when the service comes back. |
| Load | A fixed number of workers (`JOB_WORKERS`) processes the queue. |
| Health | `/api/health` for the website, `/health` for the service, `/api/v1/ready` for database, AI model, OCR and disk. |
| Logs | One JSON object per line with a request ID (`LOG_FORMAT=json`). |
| Data | The database and original files live in the `backend_data` volume. Back that volume up. |

All settings are listed in [.env.example](.env.example). Known limits: everyone shares one password, there are no roles, and the service runs as a single process because the job queue lives inside it.

## Architecture

```mermaid
flowchart TD
    B[Browser] --> W[Next.js website<br/>sign-in, allow-listed proxy]
    W -->|API key| S[FastAPI service]
    S --> Q[Job queue<br/>fixed workers, resumes after restart]
    Q --> P{File type}
    P -->|PDF| T[PyMuPDF text with rows kept]
    P -->|Scan or photo| O[Tesseract or Windows OCR]
    P -->|XLSX, XLS, CSV| C[Column headings<br/>no AI]
    T --> X[Split into invoices and chunks]
    O --> X
    X --> A[Ollama Qwen 2.5 3B<br/>schema-constrained JSON]
    A --> G[Keep only values printed in the text<br/>fill gaps with patterns]
    G --> V[Validation]
    C --> V
    V --> D[(SQLite<br/>data, history, full-text index)]
```

Design choices: SQLite and an in-process queue keep the system installable without other servers; the local model keeps financial documents private; arithmetic and duplicate checks are plain code, never the model.

### Database

```mermaid
erDiagram
    documents ||--o| document_extractions : has
    documents ||--o| document_validations : has
    documents ||--o{ audit_logs : has
    documents ||--o{ background_jobs : has
    documents ||--o| documents_fts : "indexed in"
```

| Table | Holds |
| :--- | :--- |
| `documents` | File name, type, size, status, text that was read, page count, error |
| `document_extractions` | Invoice fields, line items, trust scores, the invoices inside ledgers and batches, method and notes |
| `document_validations` | Result of each check and the reasons for review |
| `audit_logs` | Corrections, approvals and values replaced by reprocessing, with who and when |
| `background_jobs` | Status and progress of each job |
| `documents_fts` | Full-text search index |

Original files are stored in `data/uploads`. Installing `chromadb` adds meaning-based matches to search; it is optional and not part of the tests.

## API

Interactive documentation is at `http://localhost:8000/docs`. Send `X-API-Key` when `BACKEND_API_KEY` is set.

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/v1/documents/upload` | Upload a file and queue it |
| `GET` | `/api/v1/jobs/{id}` | Progress of a job |
| `GET` | `/api/v1/documents` | List, filtered by status or supplier |
| `GET` | `/api/v1/documents/{id}` | Fields, checks and history |
| `GET` | `/api/v1/documents/{id}/file` | Original file |
| `PUT` | `/api/v1/documents/{id}/correct` | Correct fields and check again |
| `POST` | `/api/v1/documents/{id}/approve` | Accept a flagged document |
| `POST` | `/api/v1/documents/{id}/reprocess` | Read the file again |
| `DELETE` | `/api/v1/documents/{id}` | Delete the document and its file |
| `POST` | `/api/v1/reconcile` | Compare two documents |
| `GET` | `/api/v1/search` | Search |
| `GET` | `/api/v1/export.csv` | Every invoice as one row |
| `GET` | `/api/v1/ready` | State of each dependency |

## Evaluation

Measured on the 25 labelled files in `benchmark_data`, on the development computer: Windows, a local GPU, `qwen2.5:3b` already loaded, and **Windows' basic OCR because Tesseract was not installed**. The full report, including every wrong field, is in [benchmark_report.md](benchmark_report.md).

| Field Name | True Positives (TP) | False Positives (FP) | False Negatives (FN) | Precision | Recall | F1-Score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `invoice_number` | 15 | 4 | 5 | 0.7895 | 0.7500 | 0.7692 |
| `invoice_date` | 15 | 0 | 4 | 1.0000 | 0.7895 | 0.8824 |
| `supplier_name` | 17 | 1 | 2 | 0.9444 | 0.8947 | 0.9189 |
| `total_amount` | 20 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |
| `line_items_count` | 16 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |
| **Macro Average** | - | - | - | **0.9468** | **0.8868** | **0.9141** |
| **Micro Average** | 83 | 5 | 11 | **0.9432** | **0.8830** | **0.9121** |

| Pipeline Check | Result | Count |
| :--- | :---: | :---: |
| Valid documents processed | **1.0000** | 20 / 20 |
| Valid documents rejected (failure rate) | **0.0000** | 0 / 20 |
| Corrupted files rejected | **1.0000** | 5 / 5 |
| Unhandled crashes | **0** | 0 / 25 |
| Arithmetic problems caught | **1.0000** | 3 / 3, with 0 false alarms |

| Average time per file | Seconds |
| :--- | ---: |
| PDF | 2.46 |
| Image | 2.51 |
| Spreadsheet | 0.00 |
| All Documents (Overall) | 1.49 |

Read these numbers with care: the files are synthetic, the extraction rules were developed with them at hand, and most of the remaining errors come from scans. Accuracy on unfamiliar real invoices will be lower. A wrong value counts as both a false positive and a false negative.

Reproduce with `python scripts/evaluate_system.py`.

## Tests

```bash
pip install -r requirements-dev.txt
python -m unittest discover -s tests -t . -p "test_*.py"
npm test
```

63 Python tests and 5 website tests cover parsing, OCR, extraction, validation, reconciliation, the API, access control, restart recovery and failures. The AI model is replaced by fixed answers in tests; the evaluation above uses the real one. GitHub Actions runs everything on each push ([ci.yml](.github/workflows/ci.yml)).

## AI prompts and disclosure

The model runs with temperature 0 and must answer in a fixed JSON schema. The prompt is in [ollama_client.py](python_service/extraction/ollama_client.py):

```text
You are a strict, high-accuracy financial document information extractor.
Analyze the provided document text and extract the structured financial data.
You MUST output ONLY valid JSON conforming to the given schema.
CRITICAL RULES:
1. NEVER invent, hallucinate, or guess values. If a field is not present or uncertain, return null.
2. Do not invent line items. Only extract line items explicitly printed in the text.
3. Clean numeric fields: output numbers as floats without currency symbols (e.g. 1250.00, not "$1,250.00"). Keep minus signs.
4. Output the ISO 4217 currency code (e.g. USD, EUR, GBP).
5. supplier_name is the business that issued the document, usually the name at the top. customer_name is who is billed ("Bill to").
6. Copy subtotal, tax and total exactly as printed, even if they do not add up.
7. Tax, shipping and totals rows are not line items.
```

The model is the standard `qwen2.5:3b`; it has not been fine-tuned. `scripts/tune_qwen3b_lora.py` is an untested starting point, and its dataset is built from the benchmark files, so a model trained on it must be evaluated on different documents.

AI tools used in development: Ollama Qwen 2.5 3B (extraction at runtime), Antigravity (first version), CodeRabbit (review), and Claude Code (audit, fixes and version 2).

## Walkthrough outline

1. Start the app and sign in.
2. Drop a PDF, a scan and a spreadsheet together and follow the queue.
3. Open the invoice that does not add up, correct it beside the original, save, and show the history.
4. Upload the same invoice twice to show the duplicate check.
5. Reconcile `pdf_02_multi_item.pdf` with `sheet_02_discrepant_register.xlsx` to show a wrong total being caught.
6. Search in plain words and export to CSV.

## License

MIT
