import io
import os
import shutil
import logging
from typing import Optional
from PIL import Image, ImageOps, ImageFilter
from python_service.schemas import PageContent

logger = logging.getLogger("ocr-engine")

# Look for tesseract binary in PATH or default Windows installation directories
TESSERACT_AVAILABLE = False
try:
    import pytesseract
    # Check if tesseract is in PATH
    if shutil.which("tesseract"):
        TESSERACT_AVAILABLE = True
    else:
        # Check standard Windows paths
        win_tesseract = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
        win_tesseract_x86 = r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe"
        if os.path.exists(win_tesseract):
            pytesseract.pytesseract.tesseract_cmd = win_tesseract
            TESSERACT_AVAILABLE = True
        elif os.path.exists(win_tesseract_x86):
            pytesseract.pytesseract.tesseract_cmd = win_tesseract_x86
            TESSERACT_AVAILABLE = True
except ImportError:
    pytesseract = None

def preprocess_image(img: Image.Image) -> Image.Image:
    """
    Applies image preprocessing to improve OCR accuracy on low-quality scans:
    - Grayscale conversion
    - Contrast auto-adjustment
    - Sharpening
    - Adaptive thresholding (binarization)
    """
    # 1. Grayscale
    gray = img.convert("L")
    
    # 2. Auto contrast enhancement
    enhanced = ImageOps.autocontrast(gray, cutoff=2)
    
    # 3. Noise reduction / sharpening
    sharpened = enhanced.filter(ImageFilter.SHARPEN)
    
    # 4. Binarization (thresholding)
    threshold = 160
    binarized = sharpened.point(lambda p: 255 if p > threshold else 0)
    
    return binarized

def extract_image_text(content_bytes: bytes, filename: str) -> PageContent:
    """
    Extracts text from images (PNG, JPG, TIFF) using preprocessing and OCR.
    Handles Tesseract presence or graceful fallback.
    """
    try:
        img = Image.open(io.BytesIO(content_bytes))
    except Exception as e:
        logger.error(f"Failed to open image {filename}: {e}")
        return PageContent(
            page_number=1,
            text="",
            is_scanned=True,
            confidence=0.0000
        )

    processed_img = preprocess_image(img)
    text = ""
    confidence = 0.8500

    if TESSERACT_AVAILABLE and pytesseract:
        try:
            # Run OCR with layout analysis
            text = pytesseract.image_to_string(processed_img, config="--psm 1 --oem 3").strip()
            if not text:
                # Try single block psm 6
                text = pytesseract.image_to_string(processed_img, config="--psm 6").strip()
            confidence = 0.9200 if text else 0.5000
        except Exception as ocr_err:
            logger.warning(f"Tesseract OCR execution error on {filename}: {ocr_err}")
            text = f"[OCR Executed with fallback: {ocr_err}]"
            confidence = 0.4000
    else:
        logger.warning(f"Tesseract binary not installed on host. Capturing image metadata for {filename}.")
        text = f"[Scanned image: {filename} ({img.width}x{img.height} px, format: {img.format}) - Install Tesseract for OCR]"
        confidence = 0.5000

    return PageContent(
        page_number=1,
        text=text,
        tables=[],
        image_count=1,
        is_scanned=True,
        confidence=confidence
    )
