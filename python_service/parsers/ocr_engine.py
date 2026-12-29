"""OCR for scans and photos: Tesseract when installed, otherwise the engine built into Windows."""
import io
import logging
import os
import shutil
import subprocess
import sys
import tempfile
from typing import List, Optional, Tuple
from PIL import Image, ImageOps, ImageSequence
from python_service.parsers.layout import Word, rows_from_words
from python_service.schemas import PageContent

logger = logging.getLogger("ocr-engine")

Image.MAX_IMAGE_PIXELS = 120_000_000  # Pillow raises an error at twice this, which stops decompression bombs
TARGET_WIDTH, MAX_SIDE = 1800, 6000
# Windows does not report confidence and misreads small print, so its results always go to review
WINDOWS_CONFIDENCE = 0.50

try:
    import pytesseract
    _tesseract = shutil.which("tesseract") or next(
        (p for p in (r"C:\Program Files\Tesseract-OCR\tesseract.exe", r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe") if os.path.exists(p)), None)
    if _tesseract:
        pytesseract.pytesseract.tesseract_cmd = _tesseract
except ImportError:
    pytesseract = None
    _tesseract = None


def available_engine() -> Optional[str]:
    if pytesseract and _tesseract:
        return "tesseract"
    if sys.platform == "win32" and shutil.which("powershell"):
        return "windows"
    return None


def preprocess_image(img: Image.Image) -> Image.Image:
    """Straightens, enlarges small print, and evens out contrast for low-quality scans."""
    gray = ImageOps.exif_transpose(img).convert("L")
    scale = min(max(1.0, min(2.0, TARGET_WIDTH / gray.width)), MAX_SIDE / max(gray.size))
    if scale != 1.0:
        gray = gray.resize((max(1, round(gray.width * scale)), max(1, round(gray.height * scale))), Image.Resampling.BICUBIC)
    return ImageOps.autocontrast(gray)


def _read_tesseract(img: Image.Image) -> Tuple[List[Word], float]:
    data = pytesseract.image_to_data(img, config="--psm 3 --oem 3", output_type=pytesseract.Output.DICT, timeout=120)
    words, scores = [], []
    for text, conf, x, y, w, h in zip(data["text"], data["conf"], data["left"], data["top"], data["width"], data["height"]):
        if text.strip() and float(conf) >= 0:
            words.append((x, y, x + w, y + h, text.strip()))
            scores.append(float(conf) / 100)
    return words, round(sum(scores) / len(scores), 2) if scores else 0.0


def _read_windows(img: Image.Image) -> Tuple[List[Word], float]:
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "windows_ocr.ps1")
    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, "page.png")
        img.save(path)
        out = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, path],
            capture_output=True, timeout=120, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if out.returncode != 0:
        raise RuntimeError(out.stderr.decode("utf-8", "replace")[:300])
    words = []
    for line in out.stdout.decode("utf-8-sig", "replace").splitlines():
        parts = line.split("\t", 4)
        if len(parts) == 5:
            x, y, w, h = (float(p.replace(",", ".")) for p in parts[:4])
            words.append((x, y, x + w, y + h, parts[4]))
    return words, WINDOWS_CONFIDENCE if words else 0.0


def ocr_image(img: Image.Image, label: str, page_number: int = 1) -> PageContent:
    engine = available_engine()
    text, confidence = "", 0.0
    if engine is None:
        logger.warning(f"No OCR engine is installed, so {label} cannot be read.")
    else:
        try:
            words, confidence = (_read_tesseract if engine == "tesseract" else _read_windows)(preprocess_image(img))
            text = rows_from_words(words)
        except Exception as e:
            logger.error(f"OCR failed on {label}: {e}")
            confidence = 0.0
    return PageContent(page_number=page_number, text=text, image_count=1, is_scanned=True, confidence=confidence)


def extract_image_pages(content_bytes: bytes, filename: str) -> List[PageContent]:
    """Reads every page of an image file. TIFF scans often hold several."""
    img = Image.open(io.BytesIO(content_bytes))
    return [ocr_image(frame.copy(), f"{filename} page {i}", i) for i, frame in enumerate(ImageSequence.Iterator(img), start=1)]


def extract_image_text(content_bytes: bytes, filename: str) -> PageContent:
    """Reads the first page of an image file."""
    try:
        return ocr_image(Image.open(io.BytesIO(content_bytes)), filename)
    except Exception as e:
        logger.error(f"Failed to open image {filename}: {e}")
        return PageContent(page_number=1, is_scanned=True, confidence=0.0)
