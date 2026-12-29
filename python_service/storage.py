"""Keeps the original uploaded bytes so a document can be shown and processed again."""
import os
from typing import Optional
from python_service.db.database import data_dir

def _upload_path(document_id: str, db_path: Optional[str] = None) -> str:
    return os.path.join(data_dir(db_path), "uploads", f"{os.path.basename(document_id)}.bin")

def save_upload(document_id: str, content: bytes, db_path: Optional[str] = None) -> None:
    path = _upload_path(document_id, db_path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(content)

def load_upload(document_id: str, db_path: Optional[str] = None, exists_only: bool = False) -> Optional[bytes]:
    """The file's bytes, or None if it was not kept. With exists_only, returns empty bytes instead of reading it."""
    path = _upload_path(document_id, db_path)
    if exists_only:
        return b"" if os.path.exists(path) else None
    try:
        with open(path, "rb") as f:
            return f.read()
    except FileNotFoundError:
        return None

def delete_upload(document_id: str, db_path: Optional[str] = None) -> None:
    try:
        os.remove(_upload_path(document_id, db_path))
    except FileNotFoundError:
        pass
