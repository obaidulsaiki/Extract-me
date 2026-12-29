from typing import List, Dict, Any, Optional
from enum import Enum
from pydantic import BaseModel, Field

class ValidationSeverity(str, Enum):
    CRITICAL = "CRITICAL"
    WARNING = "WARNING"
    INFO = "INFO"

class ValidationRuleResult(BaseModel):
    rule_name: str
    passed: bool
    severity: ValidationSeverity
    message: str
    expected: Optional[Any] = None
    actual: Optional[Any] = None
    field: Optional[str] = None

class DocumentValidationReport(BaseModel):
    filename: str
    is_valid: bool
    total_rules: int
    passed_rules: int
    failed_rules: int
    requires_manual_review: bool
    error_tags: List[str] = Field(default_factory=list)
    rules: List[ValidationRuleResult] = Field(default_factory=list)

class RecordMatch(BaseModel):
    invoice_number: Optional[str] = None
    supplier_name: Optional[str] = None
    source_total: Optional[float] = None
    target_total: Optional[float] = None
    status: str = Field(..., description="matched, mismatch, missing_in_target or missing_in_source")
    score: float = 0.0
    discrepancies: List[str] = Field(default_factory=list)
    matched_fields: Dict[str, Any] = Field(default_factory=dict)

class CrossDocumentReconciliation(BaseModel):
    source_doc: str
    target_doc: str
    is_reconciled: bool
    match_score: float = Field(..., description="Reconciliation similarity 0.0 to 1.0")
    discrepancies: List[str] = Field(default_factory=list)
    reconciled_fields: Dict[str, Any] = Field(default_factory=dict)
    records: List[RecordMatch] = Field(default_factory=list)
