import io
import os
import logging
from typing import Tuple

logger = logging.getLogger("corrupted-handler")

MAGIC_BYTES = {
    ".pdf": b"%PDF-",
    ".png": b"\x89PNG\r\n\x1a\n",
    ".jpg": b"\xff\xd8\xff",
    ".jpeg": b"\xff\xd8\xff",
    ".tif": (b"II*\x00", b"MM\x00*"),
    ".tiff": (b"II*\x00", b"MM\x00*"),
    ".xlsx": b"PK\x03\x04",
    ".xls": b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1",
}

MAX_FILE_SIZE = int(os.getenv("MAX_UPLOAD_MB", "100")) * 1024 * 1024

def validate_file_integrity(content_bytes: bytes, filename: str) -> Tuple[bool, str]:
    """
    Validates file headers, byte integrity, and size limits to trap corrupted files early.
    Returns (is_valid, error_message).
    """
    if len(content_bytes) == 0:
        return False, "File is completely empty (0 bytes)."

    if len(content_bytes) > MAX_FILE_SIZE:
        return False, f"File size exceeds maximum allowed limit of {MAX_FILE_SIZE // (1024*1024)}MB."

    ext = os.path.splitext(filename)[1].lower()

    # Check magic bytes for binary formats
    if ext in MAGIC_BYTES:
        signatures = MAGIC_BYTES[ext]
        if isinstance(signatures, tuple):
            if not any(content_bytes.startswith(sig) for sig in signatures):
                return False, f"File signature mismatch: {filename} does not match valid {ext.upper()} magic bytes."
        else:
            if not content_bytes.startswith(signatures):
                return False, f"File signature mismatch: {filename} does not match valid {ext.upper()} magic bytes."

    # For text formats (.csv), check for binary null bytes indicating corruption
    if ext == ".csv":
        # Check first 4KB for null bytes
        sample = content_bytes[:4096]
        if b"\x00" in sample:
            return False, f"Corrupted CSV: {filename} contains invalid binary null bytes."

    return True, ""
