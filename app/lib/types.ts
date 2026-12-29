export type Status = "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED" | "REVIEW_REQUIRED";

export interface LineItem {
  description: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

export interface InvoiceFields {
  invoice_number: string | null;
  invoice_date: string | null;
  supplier_name: string | null;
  customer_name: string | null;
  currency: string | null;
  subtotal: number | null;
  tax_amount: number | null;
  total_amount: number | null;
  line_items: LineItem[];
}

export interface Extraction extends InvoiceFields {
  kind: "invoice" | "ledger" | "batch";
  records: (InvoiceFields & { source: string | null })[];
  confidence_scores: Record<string, number>;
  notes: string[];
}

export interface DocumentRow {
  id: string;
  filename: string;
  file_type: string;
  file_size: number;
  status: Status;
  total_pages: number;
  error_message: string | null;
  created_at: string;
  invoice_number: string | null;
  invoice_date: string | null;
  supplier_name: string | null;
  currency: string | null;
  total_amount: number | null;
  kind?: Extraction["kind"] | null;
  record_count?: number;
  error_tags?: string[];
}

export interface DocumentDetail extends DocumentRow {
  raw_text: string | null;
  has_file: boolean;
  extraction: Extraction | null;
  validation: { is_valid: number; requires_manual_review: number; rules: Rule[] } | null;
  audit_logs: AuditEntry[];
}

export interface Rule {
  rule_name: string;
  passed: boolean;
  severity: "CRITICAL" | "WARNING" | "INFO";
  message: string;
  field: string | null;
}

export interface AuditEntry {
  id: string;
  action: "CORRECTION" | "REPROCESS" | "APPROVAL";
  field_name: string;
  old_value: string;
  new_value: string;
  performed_by: string;
  timestamp: string;
}

export interface Reconciliation {
  source_doc: string;
  target_doc: string;
  is_reconciled: boolean;
  match_score: number;
  discrepancies: string[];
  records: {
    invoice_number: string | null;
    supplier_name: string | null;
    source_total: number | null;
    target_total: number | null;
    status: "matched" | "mismatch" | "missing_in_target" | "missing_in_source";
    discrepancies: string[];
  }[];
}
