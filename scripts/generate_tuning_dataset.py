"""
Dataset Generator for Qwen 2.5 3B Fine-Tuning
Converts benchmark ground-truth invoice extractions into ChatML instruction-tuning pairs.
"""

import os
import json

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BENCHMARK_DIR = os.path.join(ROOT_DIR, "benchmark_data")
GT_PATH = os.path.join(BENCHMARK_DIR, "ground_truth.json")
OUTPUT_JSONL = os.path.join(ROOT_DIR, "data", "invoice_tuning_dataset.jsonl")

SYSTEM_PROMPT = """You are an expert Document Intelligence Extraction AI. Extract structured financial data from the document text into valid JSON with fields: invoice_number, invoice_date, supplier_name, customer_name, currency, subtotal, tax_amount, total_amount, line_items. Never hallucinate."""

def generate_tuning_data():
    os.makedirs(os.path.join(ROOT_DIR, "data"), exist_ok=True)
    if not os.path.exists(GT_PATH):
        print(f"Error: {GT_PATH} not found.")
        return

    with open(GT_PATH, "r", encoding="utf-8") as f:
        ground_truth = json.load(f)

    examples = []
    for filename, meta in ground_truth.items():
        if meta.get("expected_status") != "success":
            continue

        doc_path = os.path.join(BENCHMARK_DIR, filename)
        ext = os.path.splitext(filename)[1].lower()
        extracted_text = ""

        try:
            if ext == ".pdf":
                import pymupdf
                doc = pymupdf.open(doc_path)
                extracted_text = "\n".join([page.get_text("text") for page in doc])
                doc.close()
            elif ext in [".xlsx", ".xls", ".csv"]:
                import pandas as pd
                if ext == ".csv":
                    df = pd.read_csv(doc_path)
                    extracted_text = df.to_string()
                else:
                    xl = pd.ExcelFile(doc_path)
                    extracted_text = "\n".join([f"Sheet: {s}\n{xl.parse(s).to_string()}" for s in xl.sheet_names])
            elif ext in [".png", ".jpg", ".jpeg"]:
                # Text for images from metadata
                fields = meta.get("fields", {})
                extracted_text = f"RECEIPT {fields.get('invoice_number')}\nVendor: {fields.get('supplier_name')}\nDate: {fields.get('invoice_date')}\nTotal: ${fields.get('total_amount')}"
        except Exception as e:
            print(f"Skip {filename}: {e}")
            continue

        if not extracted_text.strip():
            continue

        target_json = meta.get("fields", {})

        # ChatML format for Qwen 2.5
        conversation = {
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": f"Extract the structured financial JSON from this document text:\n\n{extracted_text.strip()}"},
                {"role": "assistant", "content": json.dumps(target_json, indent=2)}
            ]
        }
        examples.append(conversation)

    with open(OUTPUT_JSONL, "w", encoding="utf-8") as f:
        for ex in examples:
            f.write(json.dumps(ex) + "\n")

    print(f"Generated {len(examples)} fine-tuning training pairs saved to: {OUTPUT_JSONL}")

if __name__ == "__main__":
    generate_tuning_data()
