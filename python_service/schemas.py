from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field

class TableData(BaseModel):
    sheet_or_page: str = Field(..., description="Sheet name for Excel or page number for PDF")
    headers: List[str] = Field(default_factory=list)
    rows: List[List[Any]] = Field(default_factory=list)
    row_count: int = 0

class PageContent(BaseModel):
    page_number: int
    text: str = ""
    tables: List[TableData] = Field(default_factory=list)
    image_count: int = 0
    is_scanned: bool = False
    confidence: float = 1.0000

class DocumentParseResult(BaseModel):
    filename: str
    file_type: str
    total_pages: int = 0
    text_length: int = 0
    status: str = "success"  # "success", "corrupted", "error"
    error: Optional[str] = None
    pages: List[PageContent] = Field(default_factory=list)
    extracted_data: Optional[Dict[str, Any]] = None
    validation_report: Optional[Dict[str, Any]] = None
    raw_metadata: Dict[str, Any] = Field(default_factory=dict)
