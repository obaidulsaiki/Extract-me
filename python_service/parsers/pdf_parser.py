import io
import logging
import os
from typing import List, Tuple
import pymupdf as fitz
from python_service.schemas import DocumentParseResult, PageContent, TableData
from python_service.parsers.layout import rows_from_words
from python_service.parsers.ocr_engine import extract_image_text

logger = logging.getLogger("pdf-parser")

MAX_PDF_PAGES = int(os.getenv("MAX_PDF_PAGES", "2000"))

def extract_pdf(content_bytes: bytes, filename: str, include_tables: bool = True) -> DocumentParseResult:
    """
    Extracts text and tables from a digital PDF using PyMuPDF.
    Detects scanned pages (low text density + images) and invokes OCR fallback.
    """
    try:
        doc = fitz.open(stream=content_bytes, filetype="pdf")
    except Exception as e:
        logger.error(f"PyMuPDF failed to open PDF {filename}: {e}")
        return DocumentParseResult(
            filename=filename,
            file_type=".pdf",
            status="corrupted",
            error=f"Corrupted or unreadable PDF: {str(e)}"
        )

    total_pages = len(doc)
    problem = None
    if doc.needs_pass:
        problem = "This PDF is password protected. Remove the password and upload it again."
    elif total_pages > MAX_PDF_PAGES:
        problem = f"This PDF has {total_pages} pages; the limit is {MAX_PDF_PAGES}."
    if problem:
        doc.close()
        return DocumentParseResult(filename=filename, file_type=".pdf", status="error", error=problem)

    pages: List[PageContent] = []
    total_text_length = 0

    for page_idx in range(total_pages):
        page = doc[page_idx]
        text = rows_from_words((w[0], w[1], w[2], w[3], w[4]) for w in page.get_text("words"))
        images = page.get_images(full=True)
        image_count = len(images)

        # Scanned page detection heuristic:
        # If text is minimal (< 30 characters) and has embedded images, or zero text with images
        is_scanned = (len(text) < 30 and image_count > 0) or (len(text) == 0 and image_count > 0)
        confidence = 1.0000

        if is_scanned:
            logger.info(f"Page {page_idx + 1} of {filename} detected as scanned. Extracting pixmap for OCR.")
            # Render page to high-res image for OCR
            pix = page.get_pixmap(dpi=200)
            img_bytes = pix.tobytes("png")
            ocr_page = extract_image_text(img_bytes, f"{filename}_page_{page_idx+1}.png")
            if ocr_page.text:
                text = ocr_page.text
                confidence = ocr_page.confidence

        # Table detection via PyMuPDF find_tables if digital
        tables: List[TableData] = []
        try:
            # Slow on long files, so only done when the caller wants table grids
            tab_finder = page.find_tables() if include_tables else None
            if tab_finder and len(tab_finder.tables) > 0:
                for idx, t in enumerate(tab_finder.tables):
                    extracted = t.extract()
                    if extracted and len(extracted) > 1:
                        headers = [str(c or "").strip() for c in extracted[0]]
                        rows = extracted[1:]
                        tables.append(TableData(
                            sheet_or_page=f"Page {page_idx + 1} - Table {idx + 1}",
                            headers=headers,
                            rows=rows,
                            row_count=len(rows)
                        ))
        except Exception as te:
            logger.debug(f"Table detection skipped on page {page_idx+1}: {te}")

        total_text_length += len(text)
        pages.append(PageContent(
            page_number=page_idx + 1,
            text=text,
            tables=tables,
            image_count=image_count,
            is_scanned=is_scanned,
            confidence=confidence
        ))

    doc.close()

    return DocumentParseResult(
        filename=filename,
        file_type=".pdf",
        total_pages=total_pages,
        text_length=total_text_length,
        status="success",
        pages=pages,
        raw_metadata={"page_count": total_pages}
    )
