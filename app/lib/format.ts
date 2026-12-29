export function money(amount: number | null | undefined, currency?: string | null): string {
  if (amount === null || amount === undefined) return "–";
  const digits = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  if (!currency) return amount.toLocaleString(undefined, digits);
  try {
    return amount.toLocaleString(undefined, { style: "currency", currency });
  } catch {
    return `${amount.toLocaleString(undefined, digits)} ${currency}`;
  }
}

export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const dateTime = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export const FIELD_LABELS: Record<string, string> = {
  invoice_number: "Invoice number",
  invoice_date: "Invoice date",
  supplier_name: "Supplier",
  customer_name: "Customer",
  currency: "Currency",
  subtotal: "Subtotal",
  tax_amount: "Tax",
  total_amount: "Total",
  line_items: "Line items",
};

/** Short reasons for the documents list. */
export const TAG_LABELS: Record<string, string> = {
  MISSING_INVOICE_NUMBER: "No invoice number",
  MISSING_INVOICE_DATE: "No date",
  MISSING_SUPPLIER_NAME: "No supplier",
  MISSING_TOTAL_AMOUNT: "No total",
  CALCULATION_MISMATCH_TOTAL: "Total does not add up",
  LINE_ITEMS_SUBTOTAL_MISMATCH: "Items do not add up",
  LINE_ITEM_MATH_MISMATCH: "Item price is off",
  NON_POSITIVE_TOTAL: "Total is not positive",
  DUPLICATE_INVOICE: "Duplicate",
  LOW_CONFIDENCE: "Hard to read",
  UNCLEAR_DATE: "Unclear date",
  AI_EXTRACTION_UNAVAILABLE: "Read without AI",
  PARTIALLY_READ: "Partly read",
};
