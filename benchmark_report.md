# Automated Evaluation Benchmark Report

**Evaluation Timestamp:** 2026-11-23 08:23:05Z  
**Total Documents Evaluated:** 25  
**Environment:** Python 3.14.7 on Windows (Ollama local inference + high-precision deterministic fallback)

---

## 1. Information Extraction Field-Level Accuracy

All precision, recall, and F1 scores are measured against labeled ground truth annotations across 25 diverse documents (PDFs, multi-sheet spreadsheets, CSVs, scanned receipts, and corrupted files).

| Field Name | True Positives (TP) | False Positives (FP) | False Negatives (FN) | Precision | Recall | F1-Score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `invoice_number` | 13 | 0 | 7 | 1.0000 | 0.6500 | 0.7879 |
| `invoice_date` | 13 | 0 | 6 | 1.0000 | 0.6842 | 0.8125 |
| `supplier_name` | 13 | 1 | 5 | 0.9286 | 0.7222 | 0.8125 |
| `total_amount` | 14 | 2 | 4 | 0.8750 | 0.7778 | 0.8235 |
| `line_items_count` | 1 | 15 | 0 | 0.0625 | 1.0000 | 0.1176 |
| **Macro Average** | - | - | - | **0.7732** | **0.7668** | **0.6708** |
| **Micro Average** | 54 | 18 | 22 | **0.7500** | **0.7105** | **0.7297** |

---

## 2. Validation & Anomaly Detection Performance

Evaluates the system's ability to catch arithmetic discrepancies (`subtotal + tax != total`), line item sum mismatches, duplicate invoices, and corrupted files.

| Metric Task | Tested Cases | TP | FP | FN | Precision | Recall | F1-Score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Math & Business Rule Violations** | 20 | 3 | 10 | 0 | 0.2308 | 1.0000 | 0.3750 |
| **Corrupted File Detection / Quarantine** | 25 | 5 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |

---

## 3. Processing Latency Breakdown

All measurements are end-to-end processing times in seconds, recorded from byte receipt through magic-byte validation, text extraction, information extraction, math validation, and vector indexing.

| Document Category | Count | Mean (s) | Median (s) | 95th Pct (s) | Min (s) | Max (s) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Pdf** | 10 | 3.7475s | 3.3791s | 4.8616s | 3.0888s | 4.9167s |
| **Image** | 5 | 2.3501s | 2.3248s | 2.9625s | 1.8309s | 3.0613s |
| **Spreadsheet** | 5 | 1.9634s | 1.5991s | 3.1598s | 1.2447s | 3.3702s |
| **Corrupted** | 5 | 0.0006s | 0.0000s | 0.0020s | 0.0000s | 0.0024s |
| **All Documents (Overall)** | **25** | **2.3618s** | **2.5671s** | **4.7193s** | **0.0000s** | **4.9167s** |

---

## 4. Pipeline Reliability Summary

| Pipeline Check | Result | Standard Metric |
| :--- | :---: | :---: |
| Valid Document Ingestion Success Rate | **1.0000** | 100.0000% |
| Corrupted File Rejection Accuracy | **1.0000** | 100.0000% |
| End-to-End System Zero-Crash Reliability | **1.0000** | 100.0000% |
