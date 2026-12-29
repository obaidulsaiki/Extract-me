import io
import os
import csv
import logging
from typing import List, Any
import openpyxl
import pandas as pd
from python_service.schemas import DocumentParseResult, PageContent, TableData

logger = logging.getLogger("spreadsheet-parser")

def extract_spreadsheet(content_bytes: bytes, filename: str) -> DocumentParseResult:
    """
    Parses multi-sheet Excel files (.xlsx, .xls) and CSVs.
    Preserves all sheets, column headers, cell values, and formats.
    """
    ext = os.path.splitext(filename)[1].lower() if hasattr(os, "path") else filename[filename.rfind("."):].lower()
    pages: List[PageContent] = []
    total_text = []

    try:
        if ext == ".xls":
            # Old binary format, read through pandas and xlrd
            try:
                sheets = pd.read_excel(io.BytesIO(content_bytes), sheet_name=None, header=None, dtype=object, engine="xlrd")
            except ImportError:
                raise RuntimeError("Reading .xls files needs the xlrd package: pip install xlrd")
            for sheet_idx, (name, frame) in enumerate(sheets.items()):
                rows_data = [["" if pd.isna(c) else str(c) for c in row] for row in frame.itertuples(index=False)]
                rows_data = [row for row in rows_data if any(row)]
                sheet_text = f"=== Sheet: {name} ===\n" + "\n".join("\t".join(r) for r in rows_data)
                total_text.append(sheet_text)
                pages.append(PageContent(page_number=sheet_idx + 1, text=sheet_text, tables=[TableData(
                    sheet_or_page=str(name), headers=rows_data[0] if rows_data else [], rows=rows_data[1:], row_count=max(len(rows_data) - 1, 0))]))

        elif ext == ".xlsx":
            # Load workbook with openpyxl
            wb = openpyxl.load_workbook(io.BytesIO(content_bytes), data_only=True)
            sheet_names = wb.sheetnames

            for sheet_idx, name in enumerate(sheet_names):
                ws = wb[name]
                rows_data = []
                for row in ws.iter_rows(values_only=True):
                    # Filter completely empty trailing rows
                    if any(cell is not None for cell in row):
                        rows_data.append([str(c) if c is not None else "" for c in row])

                headers = rows_data[0] if rows_data else []
                body_rows = rows_data[1:] if len(rows_data) > 1 else []

                sheet_text = f"=== Sheet: {name} ===\n"
                for r in rows_data:
                    sheet_text += "\t".join(r) + "\n"

                total_text.append(sheet_text)

                table = TableData(
                    sheet_or_page=name,
                    headers=headers,
                    rows=body_rows,
                    row_count=len(body_rows)
                )

                pages.append(PageContent(
                    page_number=sheet_idx + 1,
                    text=sheet_text.strip(),
                    tables=[table],
                    image_count=0,
                    is_scanned=False,
                    confidence=1.0000
                ))

            wb.close()

        elif ext == ".csv":
            # Auto-detect delimiter and encoding
            encoding = "utf-8-sig"
            try:
                sample_text = content_bytes.decode("utf-8-sig")[:8192]
            except UnicodeDecodeError:
                encoding = "latin-1"
                sample_text = content_bytes[:8192].decode("latin-1")

            delimiter = ","
            try:
                dialect = csv.Sniffer().sniff(sample_text, delimiters=",;\t|")
                delimiter = dialect.delimiter
            except Exception:
                # Fallback delimiter heuristics
                for cand in [",", ";", "\t", "|"]:
                    if cand in sample_text:
                        delimiter = cand
                        break

            full_text = content_bytes.decode(encoding, errors="replace")
            reader = csv.reader(io.StringIO(full_text), delimiter=delimiter)
            all_rows = [row for row in reader if any(cell.strip() for cell in row)]

            headers = all_rows[0] if all_rows else []
            body_rows = all_rows[1:] if len(all_rows) > 1 else []

            table = TableData(
                sheet_or_page="CSV_Data",
                headers=headers,
                rows=body_rows,
                row_count=len(body_rows)
            )

            pages.append(PageContent(
                page_number=1,
                text=full_text.strip(),
                tables=[table],
                image_count=0,
                is_scanned=False,
                confidence=1.0000
            ))
            total_text.append(full_text)

        full_content = "\n\n".join(total_text)
        return DocumentParseResult(
            filename=filename,
            file_type=ext,
            total_pages=len(pages),
            text_length=len(full_content),
            status="success",
            pages=pages,
            raw_metadata={"sheet_count": len(pages), "format": ext}
        )

    except Exception as e:
        logger.error(f"Error parsing spreadsheet {filename}: {e}", exc_info=True)
        return DocumentParseResult(
            filename=filename,
            file_type=ext,
            status="corrupted",
            error=f"Unreadable spreadsheet data: {str(e)}"
        )
