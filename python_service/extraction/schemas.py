from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field

class LineItem(BaseModel):
    description: str = Field(..., description="Description of the item or service")
    quantity: float = Field(default=1.0000, description="Quantity billed")
    unit_price: float = Field(default=0.0000, description="Unit price before tax")
    total_price: float = Field(default=0.0000, description="Total line price")

class InvoiceFields(BaseModel):
    invoice_number: Optional[str] = Field(None, description="Unique invoice identifier")
    invoice_date: Optional[str] = Field(None, description="ISO date, or the printed text when the date is ambiguous")
    supplier_name: Optional[str] = Field(None, description="Billing vendor or organization name")
    customer_name: Optional[str] = Field(None, description="Client, customer, or recipient name")
    currency: Optional[str] = Field(None, description="Currency code (USD, EUR, GBP, etc.)")
    subtotal: Optional[float] = Field(None, description="Subtotal amount before taxes")
    tax_amount: Optional[float] = Field(None, description="Total tax or VAT amount")
    total_amount: Optional[float] = Field(None, description="Grand total payable")
    line_items: List[LineItem] = Field(default_factory=list, description="Extracted line items")

class InvoiceRecord(InvoiceFields):
    """One invoice inside a file that holds several."""
    source: Optional[str] = Field(None, description="Pages or sheet row the record came from")

class ExtractedInvoice(InvoiceFields):
    confidence_scores: Dict[str, float] = Field(default_factory=dict, description="Heuristic trust score per field (0.0 to 1.0), not a probability")
    missing_fields: List[str] = Field(default_factory=list, description="Mandatory fields that could not be determined")
    extraction_method: str = Field(default="unknown", description="Model or heuristic used")
    kind: str = Field(default="invoice", description="invoice, ledger (spreadsheet of invoices) or batch (file with several invoices)")
    records: List[InvoiceRecord] = Field(default_factory=list, description="Individual invoices for ledgers and batches")
    notes: List[str] = Field(default_factory=list, description="Anything a reviewer should know about the reading")
