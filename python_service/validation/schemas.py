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

class CrossDocumentReconciliation(BaseModel):
    source_doc: str
    target_doc: str
    is_reconciled: bool
    match_score: float = Field(..., description="Reconciliation similarity 0.0 to 1.0")
    discrepancies: List[str] = Field(default_factory=list)
    reconciled_fields: Dict[str, Any] = Field(default_factory=dict)
