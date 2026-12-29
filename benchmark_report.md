# Automated Evaluation Benchmark Report

**Evaluation Timestamp:** 2026-12-28 22:32:32Z  
**Total Documents Evaluated:** 25  
**Environment:** Python 3.14.7 on Windows | AI model: qwen2.5:3b (already loaded) | OCR engine: windows

---

## 1. Information Extraction Field-Level Accuracy

All precision, recall, and F1 scores are measured against labeled ground truth annotations across 25 diverse documents (PDFs, multi-sheet spreadsheets, CSVs, scanned receipts, and corrupted files).

| Field Name | True Positives (TP) | False Positives (FP) | False Negatives (FN) | Precision | Recall | F1-Score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `invoice_number` | 15 | 4 | 5 | 0.7895 | 0.7500 | 0.7692 |
| `invoice_date` | 15 | 0 | 4 | 1.0000 | 0.7895 | 0.8824 |
| `supplier_name` | 17 | 1 | 2 | 0.9444 | 0.8947 | 0.9189 |
| `total_amount` | 20 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |
| `line_items_count` | 16 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |
| **Macro Average** | - | - | - | **0.9468** | **0.8868** | **0.9141** |
| **Micro Average** | 83 | 5 | 11 | **0.9432** | **0.8830** | **0.9121** |

---

## 2. Validation & Anomaly Detection Performance

Evaluates the system's ability to catch arithmetic discrepancies (`subtotal + tax != total`), line item sum mismatches, duplicate invoices, and corrupted files.

| Metric Task | Tested Cases | TP | FP | FN | Precision | Recall | F1-Score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Math & Business Rule Violations** | 20 | 3 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |
| **Corrupted File Detection / Quarantine** | 25 | 5 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |

---

## 3. Processing Latency Breakdown

All measurements are end-to-end processing times in seconds, recorded from byte receipt through magic-byte validation, text extraction, information extraction and math validation.

| Document Category | Count | Mean (s) | Median (s) | 95th Pct (s) | Min (s) | Max (s) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Pdf** | 10 | 2.4611s | 2.1655s | 3.1925s | 2.0842s | 3.3043s |
| **Image** | 5 | 2.5066s | 2.4319s | 2.8997s | 2.2476s | 2.9995s |
| **Spreadsheet** | 5 | 0.0028s | 0.0022s | 0.0056s | 0.0005s | 0.0061s |
| **Corrupted** | 5 | 0.0050s | 0.0000s | 0.0198s | 0.0000s | 0.0247s |
| **All Documents (Overall)** | **25** | **1.4873s** | **2.1121s** | **3.0446s** | **0.0000s** | **3.3043s** |

---

## 4. Pipeline Reliability Summary

| Pipeline Check | Result | Count |
| :--- | :---: | :---: |
| Valid documents processed | **1.0000** | 20 / 20 |
| Valid documents rejected (failure rate) | **0.0000** | 0 / 20 |
| Corrupted files rejected | **1.0000** | 5 / 5 |
| Unhandled crashes | **0** | 0 / 25 |

---

## 5. Every Wrong or Missing Field

| Document | Field | Expected | Extracted |
| :--- | :--- | :--- | :--- |
| `img_01_restaurant.png` | `invoice_number` | RCP-5501 | 202643301 |
| `img_01_restaurant.png` | `invoice_date` | 2026-03-01 | None |
| `img_01_restaurant.png` | `supplier_name` | Bistro Deluxe Catering | None |
| `img_02_taxi.png` | `invoice_number` | RCP-5502 | None |
| `img_02_taxi.png` | `supplier_name` | Metro Express Airport Shuttle | Airport Terminal Transfer |
| `img_03_supplies.png` | `invoice_number` | RCP-5503 | 202643303 |
| `img_03_supplies.png` | `invoice_date` | 2026-03-03 | None |
| `img_04_fuel.png` | `invoice_number` | RCP-5504 | 202643304 |
| `img_04_fuel.png` | `invoice_date` | 2026-03-04 | None |
| `img_05_courier.png` | `invoice_number` | RCP-5505 | 2026433435 |
| `img_05_courier.png` | `invoice_date` | 2026-03-05 | None |

These 25 documents are synthetic, and the extraction rules were developed with them at hand, so expect lower accuracy on unfamiliar real-world layouts.
