from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field

class LineItem(BaseModel):
    description: str = Field(..., description="Description of the item or service")
    quantity: float = Field(default=1.0000, description="Quantity billed")
    unit_price: float = Field(default=0.0000, description="Unit price before tax")
    total_price: float = Field(default=0.0000, description="Total line price")

class ExtractedInvoice(BaseModel):
    invoice_number: Optional[str] = Field(None, description="Unique invoice identifier")
    invoice_date: Optional[str] = Field(None, description="Date of issue in YYYY-MM-DD or original format")
    supplier_name: Optional[str] = Field(None, description="Billing vendor or organization name")
    customer_name: Optional[str] = Field(None, description="Client, customer, or recipient name")
    currency: str = Field(default="USD", description="Currency code (USD, EUR, GBP, etc.)")
    subtotal: Optional[float] = Field(None, description="Subtotal amount before taxes")
    tax_amount: Optional[float] = Field(None, description="Total tax or VAT amount")
    total_amount: Optional[float] = Field(None, description="Grand total payable")
    line_items: List[LineItem] = Field(default_factory=list, description="Extracted line items")
    confidence_scores: Dict[str, float] = Field(default_factory=dict, description="Field-level confidence scores (0.0 to 1.0)")
    missing_fields: List[str] = Field(default_factory=list, description="Mandatory fields that could not be determined")
    extraction_method: str = Field(default="ollama_qwen2.5_3b", description="Model or heuristic used")
