"""
Benchmark Data Generator
Creates 25 realistic, diverse benchmark test documents with ground truth JSON
covering digital PDFs, multi-sheet spreadsheets, scanned images, and corrupted edge cases.
"""

import os
import json
import fitz  # PyMuPDF
import pandas as pd
from PIL import Image, ImageDraw, ImageFont


BENCHMARK_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "benchmark_data")
os.makedirs(BENCHMARK_DIR, exist_ok=True)


def create_pdf_invoice(filepath: str, title: str, inv_num: str, date_str: str, vendor: str,
                       items: list, subtotal: float, tax: float, total: float, notes: str = ""):
    """Generate a clean digital PDF invoice using PyMuPDF."""
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)  # A4

    # Header
    page.insert_text((50, 60), vendor.upper(), fontsize=18, fontname="helv", color=(0.1, 0.2, 0.5))
    page.insert_text((50, 85), "Enterprise Software & Cloud Consulting", fontsize=10, fontname="helv", color=(0.4, 0.4, 0.4))
    page.insert_text((400, 60), title.upper(), fontsize=20, fontname="helv", color=(0.2, 0.2, 0.2))

    # Metadata
    page.insert_text((400, 90), f"Invoice #: {inv_num}", fontsize=11, fontname="helv", color=(0.1, 0.1, 0.1))
    page.insert_text((400, 108), f"Date: {date_str}", fontsize=11, fontname="helv", color=(0.1, 0.1, 0.1))
    page.insert_text((400, 126), f"Payment Terms: Net 30", fontsize=10, fontname="helv", color=(0.4, 0.4, 0.4))

    # Bill To
    page.insert_text((50, 130), "BILLED TO:", fontsize=10, fontname="helv", color=(0.4, 0.4, 0.4))
    page.insert_text((50, 145), "Acme Global Industries Ltd.", fontsize=11, fontname="helv", color=(0.1, 0.1, 0.1))
    page.insert_text((50, 160), "100 Innovation Way, Suite 400", fontsize=10, fontname="helv", color=(0.3, 0.3, 0.3))

    # Divider line
    page.draw_line(fitz.Point(50, 180), fitz.Point(545, 180), color=(0.8, 0.8, 0.8), width=1)

    # Line item table header
    page.insert_text((50, 205), "DESCRIPTION", fontsize=10, fontname="helv", color=(0.2, 0.2, 0.2))
    page.insert_text((340, 205), "QTY", fontsize=10, fontname="helv", color=(0.2, 0.2, 0.2))
    page.insert_text((410, 205), "UNIT PRICE", fontsize=10, fontname="helv", color=(0.2, 0.2, 0.2))
    page.insert_text((490, 205), "AMOUNT", fontsize=10, fontname="helv", color=(0.2, 0.2, 0.2))
    page.draw_line(fitz.Point(50, 215), fitz.Point(545, 215), color=(0.7, 0.7, 0.7), width=1)

    y = 235
    for item in items:
        page.insert_text((50, y), item["description"][:38], fontsize=10, fontname="helv", color=(0.1, 0.1, 0.1))
        page.insert_text((345, y), str(item["quantity"]), fontsize=10, fontname="helv", color=(0.1, 0.1, 0.1))
        page.insert_text((410, y), f"${item['unit_price']:.2f}", fontsize=10, fontname="helv", color=(0.1, 0.1, 0.1))
        page.insert_text((490, y), f"${item['total_price']:.2f}", fontsize=10, fontname="helv", color=(0.1, 0.1, 0.1))
        y += 24

    # Summary section
    y += 15
    page.draw_line(fitz.Point(320, y), fitz.Point(545, y), color=(0.8, 0.8, 0.8), width=1)
    y += 20
    page.insert_text((340, y), "Subtotal:", fontsize=11, fontname="helv", color=(0.2, 0.2, 0.2))
    page.insert_text((480, y), f"${subtotal:.2f}", fontsize=11, fontname="helv", color=(0.1, 0.1, 0.1))
    y += 18
    page.insert_text((340, y), "Tax (10%):", fontsize=11, fontname="helv", color=(0.2, 0.2, 0.2))
    page.insert_text((480, y), f"${tax:.2f}", fontsize=11, fontname="helv", color=(0.1, 0.1, 0.1))
    y += 20
    page.draw_line(fitz.Point(320, y - 5), fitz.Point(545, y - 5), color=(0.2, 0.2, 0.5), width=2)
    page.insert_text((340, y + 10), "Grand Total:", fontsize=12, fontname="helv", color=(0.1, 0.2, 0.5))
    page.insert_text((475, y + 10), f"${total:.2f}", fontsize=13, fontname="helv", color=(0.1, 0.2, 0.5))

    if notes:
        page.insert_text((50, y + 40), f"Note: {notes}", fontsize=9, fontname="helv", color=(0.5, 0.5, 0.5))

    doc.save(filepath)
    doc.close()


def create_image_receipt(filepath: str, vendor: str, inv_num: str, date_str: str,
                         items: list, total: float):
    """Generate a clean rendered receipt image (PNG)."""
    img = Image.new("RGB", (600, 700), color=(250, 250, 250))
    draw = ImageDraw.Draw(img)

    # Simple fallback bitmap text drawing
    y = 30
    draw.text((40, y), f"=== {vendor.upper()} ===", fill=(30, 30, 30))
    y += 30
    draw.text((40, y), f"RECEIPT / INVOICE #{inv_num}", fill=(30, 30, 30))
    y += 25
    draw.text((40, y), f"Date: {date_str}", fill=(60, 60, 60))
    y += 35
    draw.line([(40, y), (540, y)], fill=(180, 180, 180), width=1)
    y += 15

    for item in items:
        desc = item["description"][:30]
        amt = f"${item['total_price']:.2f}"
        draw.text((40, y), f"{desc} (x{item['quantity']})", fill=(40, 40, 40))
        draw.text((450, y), amt, fill=(40, 40, 40))
        y += 25

    y += 15
    draw.line([(40, y), (540, y)], fill=(180, 180, 180), width=1)
    y += 20
    draw.text((40, y), "TOTAL AMOUNT PAYABLE:", fill=(10, 10, 10))
    draw.text((440, y), f"${total:.2f}", fill=(10, 10, 10))
    y += 40
    draw.text((40, y), "Thank you for your business!", fill=(100, 100, 100))

    img.save(filepath, "PNG")


def generate_benchmark_suite():
    print(f"Generating benchmark dataset in: {BENCHMARK_DIR}")
    ground_truth = {}

    # ---------------------------------------------------------
    # 1. Ten Digital PDF Invoices
    # ---------------------------------------------------------
    pdf_specs = [
        {
            "id": "pdf_01_clean.pdf",
            "title": "Tax Invoice",
            "inv_num": "INV-2026-001",
            "date": "2026-01-15",
            "vendor": "Nexus Cloud Technologies",
            "items": [
                {"description": "Kubernetes Cluster Hosting", "quantity": 1, "unit_price": 1200.0, "total_price": 1200.0},
                {"description": "Object Storage Tier 1", "quantity": 4, "unit_price": 50.0, "total_price": 200.0}
            ],
            "subtotal": 1400.0,
            "tax": 140.0,
            "total": 1540.0,
            "valid": True,
            "expected_errors": []
        },
        {
            "id": "pdf_02_multi_item.pdf",
            "title": "Commercial Invoice",
            "inv_num": "INV-2026-002",
            "date": "2026-02-01",
            "vendor": "Apex Analytics Consulting",
            "items": [
                {"description": "Data Pipeline Architecture", "quantity": 10, "unit_price": 150.0, "total_price": 1500.0},
                {"description": "FastAPI Microservice Dev", "quantity": 8, "unit_price": 125.0, "total_price": 1000.0},
                {"description": "Security Penetration Review", "quantity": 1, "unit_price": 800.0, "total_price": 800.0}
            ],
            "subtotal": 3300.0,
            "tax": 330.0,
            "total": 3630.0,
            "valid": True,
            "expected_errors": []
        },
        {
            "id": "pdf_03_arithmetic_error.pdf",
            "title": "Tax Invoice",
            "inv_num": "INV-2026-003",
            "date": "2026-02-10",
            "vendor": "Vertex Hardware Solutions",
            "items": [
                {"description": "High Performance Server Rack", "quantity": 1, "unit_price": 5000.0, "total_price": 5000.0}
            ],
            "subtotal": 5000.0,
            "tax": 500.0,
            "total": 6000.0,  # DELIBERATE ARITHMETIC ERROR: 5000 + 500 != 6000
            "valid": False,
            "expected_errors": ["MATH_MISMATCH"]
        },
        {
            "id": "pdf_04_line_sum_mismatch.pdf",
            "title": "Invoice",
            "inv_num": "INV-2026-004",
            "date": "2026-02-14",
            "vendor": "Global Network Transport",
            "items": [
                {"description": "Dedicated 10Gbps Transit", "quantity": 1, "unit_price": 1000.0, "total_price": 1000.0},
                {"description": "Managed Router Service", "quantity": 1, "unit_price": 500.0, "total_price": 500.0}
            ],
            "subtotal": 2000.0,  # DELIBERATE LINE SUM MISMATCH: items sum to 1500, subtotal is 2000
            "tax": 200.0,
            "total": 2200.0,
            "valid": False,
            "expected_errors": ["LINE_ITEM_SUM_MISMATCH"]
        },
        {
            "id": "pdf_05_single_item.pdf",
            "title": "Service Invoice",
            "inv_num": "INV-2026-005",
            "date": "2026-02-18",
            "vendor": "CyberShield Defense Corp",
            "items": [
                {"description": "Annual SOC2 Compliance Audit", "quantity": 1, "unit_price": 8500.0, "total_price": 8500.0}
            ],
            "subtotal": 8500.0,
            "tax": 850.0,
            "total": 9350.0,
            "valid": True,
            "expected_errors": []
        },
        {
            "id": "pdf_06_large_volume.pdf",
            "title": "Hardware Order Invoice",
            "inv_num": "INV-2026-006",
            "date": "2026-02-20",
            "vendor": "Quantum Compute Devices",
            "items": [
                {"description": "GPU Compute Node 8x", "quantity": 2, "unit_price": 12000.0, "total_price": 24000.0},
                {"description": "InfiniBand Switch 400G", "quantity": 1, "unit_price": 6500.0, "total_price": 6500.0}
            ],
            "subtotal": 30500.0,
            "tax": 3050.0,
            "total": 33550.0,
            "valid": True,
            "expected_errors": []
        },
        {
            "id": "pdf_07_zero_tax.pdf",
            "title": "Export Invoice",
            "inv_num": "INV-2026-007",
            "date": "2026-02-22",
            "vendor": "Global Tech Logistics",
            "items": [
                {"description": "International Cargo Air Freight", "quantity": 1, "unit_price": 4200.0, "total_price": 4200.0}
            ],
            "subtotal": 4200.0,
            "tax": 0.0,
            "total": 4200.0,
            "valid": True,
            "expected_errors": []
        },
        {
            "id": "pdf_08_duplicate_a.pdf",
            "title": "Monthly Subscription",
            "inv_num": "INV-2026-DUP99",
            "date": "2026-02-25",
            "vendor": "SaaS Platform Pro",
            "items": [
                {"description": "Enterprise Team Seat 50x", "quantity": 50, "unit_price": 20.0, "total_price": 1000.0}
            ],
            "subtotal": 1000.0,
            "tax": 100.0,
            "total": 1100.0,
            "valid": True,
            "expected_errors": []
        },
        {
            "id": "pdf_09_duplicate_b.pdf",
            "title": "Monthly Subscription Copy",
            "inv_num": "INV-2026-DUP99",  # Exact duplicate of pdf_08
            "date": "2026-02-25",
            "vendor": "SaaS Platform Pro",
            "items": [
                {"description": "Enterprise Team Seat 50x", "quantity": 50, "unit_price": 20.0, "total_price": 1000.0}
            ],
            "subtotal": 1000.0,
            "tax": 100.0,
            "total": 1100.0,
            "valid": True,
            "expected_errors": ["DUPLICATE_INVOICE"]
        },
        {
            "id": "pdf_10_negative_amount.pdf",
            "title": "Credit Note Correction",
            "inv_num": "INV-2026-010",
            "date": "2026-02-28",
            "vendor": "Cloud Billing Adjustments",
            "items": [
                {"description": "Service Downtime SLA Credit", "quantity": 1, "unit_price": -500.0, "total_price": -500.0}
            ],
            "subtotal": -500.0,
            "tax": 0.0,
            "total": -500.0,
            "valid": False,
            "expected_errors": ["NON_POSITIVE_TOTAL"]
        }
    ]

    for spec in pdf_specs:
        fp = os.path.join(BENCHMARK_DIR, spec["id"])
        create_pdf_invoice(
            filepath=fp,
            title=spec["title"],
            inv_num=spec["inv_num"],
            date_str=spec["date"],
            vendor=spec["vendor"],
            items=spec["items"],
            subtotal=spec["subtotal"],
            tax=spec["tax"],
            total=spec["total"]
        )
        ground_truth[spec["id"]] = {
            "category": "pdf",
            "expected_status": "success",
            "is_valid": spec["valid"],
            "expected_errors": spec["expected_errors"],
            "fields": {
                "invoice_number": spec["inv_num"],
                "invoice_date": spec["date"],
                "supplier_name": spec["vendor"],
                "subtotal": spec["subtotal"],
                "tax_amount": spec["tax"],
                "total_amount": spec["total"],
                "line_items_count": len(spec["items"])
            }
        }

    # ---------------------------------------------------------
    # 2. Five Scanned Receipt Images (PNG)
    # ---------------------------------------------------------
    img_specs = [
        {
            "id": "img_01_restaurant.png",
            "vendor": "Bistro Deluxe Catering",
            "inv_num": "RCP-5501",
            "date": "2026-03-01",
            "items": [{"description": "Executive Board Luncheon", "quantity": 1, "unit_price": 450.0, "total_price": 450.0}],
            "total": 450.0,
            "valid": True,
            "expected_errors": []
        },
        {
            "id": "img_02_taxi.png",
            "vendor": "Metro Express Airport Shuttle",
            "inv_num": "RCP-5502",
            "date": "2026-03-02",
            "items": [{"description": "Airport Terminal Transfer", "quantity": 1, "unit_price": 75.0, "total_price": 75.0}],
            "total": 75.0,
            "valid": True,
            "expected_errors": []
        },
        {
            "id": "img_03_supplies.png",
            "vendor": "Office Supplies Supercenter",
            "inv_num": "RCP-5503",
            "date": "2026-03-03",
            "items": [
                {"description": "Ergonomic Keyboards", "quantity": 3, "unit_price": 80.0, "total_price": 240.0},
                {"description": "USB-C Dual Docks", "quantity": 2, "unit_price": 120.0, "total_price": 240.0}
            ],
            "total": 480.0,
            "valid": True,
            "expected_errors": []
        },
        {
            "id": "img_04_fuel.png",
            "vendor": "National Fleet Fueling",
            "inv_num": "RCP-5504",
            "date": "2026-03-04",
            "items": [{"description": "Diesel Fuel Gallons", "quantity": 40, "unit_price": 4.5, "total_price": 180.0}],
            "total": 180.0,
            "valid": True,
            "expected_errors": []
        },
        {
            "id": "img_05_courier.png",
            "vendor": "Priority Express Logistics",
            "inv_num": "RCP-5505",
            "date": "2026-03-05",
            "items": [{"description": "Overnight Legal Courier", "quantity": 1, "unit_price": 120.0, "total_price": 120.0}],
            "total": 120.0,
            "valid": True,
            "expected_errors": []
        }
    ]

    for spec in img_specs:
        fp = os.path.join(BENCHMARK_DIR, spec["id"])
        create_image_receipt(
            filepath=fp,
            vendor=spec["vendor"],
            inv_num=spec["inv_num"],
            date_str=spec["date"],
            items=spec["items"],
            total=spec["total"]
        )
        ground_truth[spec["id"]] = {
            "category": "image",
            "expected_status": "success",
            "is_valid": spec["valid"],
            "expected_errors": spec["expected_errors"],
            "fields": {
                "invoice_number": spec["inv_num"],
                "invoice_date": spec["date"],
                "supplier_name": spec["vendor"],
                "total_amount": spec["total"],
                "line_items_count": len(spec["items"])
            }
        }

    # ---------------------------------------------------------
    # 3. Five Multi-Sheet Spreadsheets & CSVs
    # ---------------------------------------------------------
    # 3a. Valid Multi-sheet Excel matching PDF_01
    xlsx_01 = os.path.join(BENCHMARK_DIR, "sheet_01_matching_register.xlsx")
    with pd.ExcelWriter(xlsx_01, engine="openpyxl") as writer:
        df_summary = pd.DataFrame([
            {"invoice_number": "INV-2026-001", "vendor": "Nexus Cloud Technologies", "invoice_date": "2026-01-15", "total_amount": 1540.0}
        ])
        df_items = pd.DataFrame([
            {"invoice_number": "INV-2026-001", "description": "Kubernetes Cluster Hosting", "quantity": 1, "total_price": 1200.0},
            {"invoice_number": "INV-2026-001", "description": "Object Storage Tier 1", "quantity": 4, "total_price": 200.0}
        ])
        df_summary.to_excel(writer, sheet_name="Summary", index=False)
        df_items.to_excel(writer, sheet_name="Items", index=False)

    ground_truth["sheet_01_matching_register.xlsx"] = {
        "category": "spreadsheet",
        "expected_status": "success",
        "is_valid": True,
        "expected_errors": [],
        "fields": {
            "invoice_number": "INV-2026-001",
            "supplier_name": "Nexus Cloud Technologies",
            "invoice_date": "2026-01-15",
            "total_amount": 1540.0,
            "line_items_count": 2
        }
    }

    # 3b. Excel Register with discrepancy against PDF_02
    xlsx_02 = os.path.join(BENCHMARK_DIR, "sheet_02_discrepant_register.xlsx")
    with pd.ExcelWriter(xlsx_02, engine="openpyxl") as writer:
        df_discrepant = pd.DataFrame([
            {"invoice_number": "INV-2026-002", "vendor": "Apex Analytics Consulting", "invoice_date": "2026-02-01", "total_amount": 4000.0}  # $4000 vs $3630
        ])
        df_discrepant.to_excel(writer, sheet_name="AccountsPayable", index=False)

    ground_truth["sheet_02_discrepant_register.xlsx"] = {
        "category": "spreadsheet",
        "expected_status": "success",
        "is_valid": True,
        "expected_errors": [],
        "fields": {
            "invoice_number": "INV-2026-002",
            "supplier_name": "Apex Analytics Consulting",
            "invoice_date": "2026-02-01",
            "total_amount": 4000.0,
            "line_items_count": 0
        }
    }

    # 3c. Clean Comma-separated CSV statement
    csv_01 = os.path.join(BENCHMARK_DIR, "sheet_03_monthly_statement.csv")
    df_csv = pd.DataFrame([
        {"invoice_number": "CSV-8801", "invoice_date": "2026-02-15", "supplier_name": "Acme Telco", "subtotal": 800.0, "tax_amount": 80.0, "total_amount": 880.0}
    ])
    df_csv.to_csv(csv_01, index=False)

    ground_truth["sheet_03_monthly_statement.csv"] = {
        "category": "spreadsheet",
        "expected_status": "success",
        "is_valid": True,
        "expected_errors": [],
        "fields": {
            "invoice_number": "CSV-8801",
            "invoice_date": "2026-02-15",
            "supplier_name": "Acme Telco",
            "total_amount": 880.0,
            "line_items_count": 0
        }
    }

    # 3d. Semicolon-delimited CSV statement (European format)
    csv_02 = os.path.join(BENCHMARK_DIR, "sheet_04_euro_statement.csv")
    with open(csv_02, "w", encoding="utf-8") as f:
        f.write("invoice_number;invoice_date;supplier_name;total_amount\n")
        f.write("EUR-9901;2026-02-20;EuroTech Berlin GmbH;1950.00\n")

    ground_truth["sheet_04_euro_statement.csv"] = {
        "category": "spreadsheet",
        "expected_status": "success",
        "is_valid": True,
        "expected_errors": [],
        "fields": {
            "invoice_number": "EUR-9901",
            "invoice_date": "2026-02-20",
            "supplier_name": "EuroTech Berlin GmbH",
            "total_amount": 1950.0,
            "line_items_count": 0
        }
    }

    # 3e. Multi-sheet Excel with 3 sheets
    xlsx_03 = os.path.join(BENCHMARK_DIR, "sheet_05_quarterly_audit.xlsx")
    with pd.ExcelWriter(xlsx_03, engine="openpyxl") as writer:
        pd.DataFrame([{"invoice_number": "AUD-01", "total": 500.0}]).to_excel(writer, sheet_name="Jan", index=False)
        pd.DataFrame([{"invoice_number": "AUD-02", "total": 750.0}]).to_excel(writer, sheet_name="Feb", index=False)
        pd.DataFrame([{"invoice_number": "AUD-03", "total": 1200.0}]).to_excel(writer, sheet_name="Mar", index=False)

    ground_truth["sheet_05_quarterly_audit.xlsx"] = {
        "category": "spreadsheet",
        "expected_status": "success",
        "is_valid": True,
        "expected_errors": [],
        "fields": {
            "invoice_number": "AUD-01",
            "total_amount": 500.0,
            "line_items_count": 0
        }
    }

    # ---------------------------------------------------------
    # 4. Five Corrupted & Edge Case Files
    # ---------------------------------------------------------
    # 4a. 0-byte empty file
    f_empty = os.path.join(BENCHMARK_DIR, "edge_01_empty.pdf")
    with open(f_empty, "wb") as f:
        pass
    ground_truth["edge_01_empty.pdf"] = {
        "category": "corrupted",
        "expected_status": "error",
        "is_valid": False,
        "expected_errors": ["EMPTY_FILE", "INVALID_MAGIC_BYTES"]
    }

    # 4b. Fake PDF with invalid header bytes
    f_fake_pdf = os.path.join(BENCHMARK_DIR, "edge_02_fake_header.pdf")
    with open(f_fake_pdf, "wb") as f:
        f.write(b"NOT_A_PDF_FILE_HEADER_GARBAGE_1234567890")
    ground_truth["edge_02_fake_header.pdf"] = {
        "category": "corrupted",
        "expected_status": "error",
        "is_valid": False,
        "expected_errors": ["INVALID_MAGIC_BYTES"]
    }

    # 4c. Truncated corrupted PDF
    f_trunc = os.path.join(BENCHMARK_DIR, "edge_03_truncated.pdf")
    with open(f_trunc, "wb") as f:
        f.write(b"%PDF-1.7\n%%EOF_TRUNCATED")
    ground_truth["edge_03_truncated.pdf"] = {
        "category": "corrupted",
        "expected_status": "error",
        "is_valid": False,
        "expected_errors": ["CORRUPTED_PDF"]
    }

    # 4d. Corrupted XLSX (valid zip header but empty/broken archive)
    f_bad_xlsx = os.path.join(BENCHMARK_DIR, "edge_04_corrupted.xlsx")
    with open(f_bad_xlsx, "wb") as f:
        f.write(b"PK\x03\x04corrupted_payload_without_central_directory")
    ground_truth["edge_04_corrupted.xlsx"] = {
        "category": "corrupted",
        "expected_status": "error",
        "is_valid": False,
        "expected_errors": ["CORRUPTED_SPREADSHEET"]
    }

    # 4e. Unsupported binary format disguised as document
    f_bin = os.path.join(BENCHMARK_DIR, "edge_05_unsupported.exe")
    with open(f_bin, "wb") as f:
        f.write(b"MZ\x90\x00\x03\x00\x00\x00This program cannot be run in DOS mode.")
    ground_truth["edge_05_unsupported.exe"] = {
        "category": "corrupted",
        "expected_status": "error",
        "is_valid": False,
        "expected_errors": ["UNSUPPORTED_EXTENSION"]
    }

    # Save ground truth metadata
    gt_path = os.path.join(BENCHMARK_DIR, "ground_truth.json")
    with open(gt_path, "w", encoding="utf-8") as f:
        json.dump(ground_truth, f, indent=2)

    print(f"Successfully generated {len(ground_truth)} benchmark documents and saved {gt_path}")


if __name__ == "__main__":
    generate_benchmark_suite()
