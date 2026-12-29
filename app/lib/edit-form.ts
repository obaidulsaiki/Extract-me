import type { InvoiceFields } from "./types";

export const TEXT_FIELDS = ["invoice_number", "invoice_date", "supplier_name", "customer_name", "currency"] as const;
export const AMOUNT_FIELDS = ["subtotal", "tax_amount", "total_amount"] as const;
type Field = (typeof TEXT_FIELDS)[number] | (typeof AMOUNT_FIELDS)[number];

/** Amounts stay as typed text while editing, so an empty box means "no value" rather than zero. */
export interface FormItem {
  description: string;
  quantity: string;
  unit_price: string;
  total_price: string;
}
export type EditForm = Record<Field, string> & { line_items: FormItem[] };

const text = (value: string | number | null | undefined) => (value === null || value === undefined ? "" : String(value));

/** Form state for a document. Always built fresh, so nothing carries over from the previous one. */
export function toEditForm(extraction: Partial<InvoiceFields> | null | undefined): EditForm {
  const fields = Object.fromEntries([...TEXT_FIELDS, ...AMOUNT_FIELDS].map((f) => [f, text(extraction?.[f])]));
  return {
    ...(fields as Record<Field, string>),
    line_items: (extraction?.line_items ?? []).map((i) => ({
      description: i.description,
      quantity: text(i.quantity),
      unit_price: text(i.unit_price),
      total_price: text(i.total_price),
    })),
  };
}

const amount = (value: string) => {
  const number = Number(value);
  return value.trim() === "" || !Number.isFinite(number) ? null : number;
};

/** What to send when saving: empty boxes clear the field. */
export function toCorrection(form: EditForm): InvoiceFields {
  return {
    ...(Object.fromEntries(TEXT_FIELDS.map((f) => [f, form[f].trim() || null])) as Pick<InvoiceFields, (typeof TEXT_FIELDS)[number]>),
    ...(Object.fromEntries(AMOUNT_FIELDS.map((f) => [f, amount(form[f])])) as Pick<InvoiceFields, (typeof AMOUNT_FIELDS)[number]>),
    line_items: form.line_items
      .filter((i) => i.description.trim() || amount(i.total_price))
      .map((i) => ({
        description: i.description.trim(),
        quantity: amount(i.quantity) ?? 0,
        unit_price: amount(i.unit_price) ?? 0,
        total_price: amount(i.total_price) ?? 0,
      })),
  };
}

/** Changing quantity or price recalculates that line's total. */
export function editItem(item: FormItem, field: keyof FormItem, value: string): FormItem {
  const next = { ...item, [field]: value };
  if (field === "quantity" || field === "unit_price") {
    const quantity = amount(next.quantity);
    const price = amount(next.unit_price);
    if (quantity !== null && price !== null) next.total_price = (Math.round(quantity * price * 100) / 100).toString();
  }
  return next;
}

/** Live arithmetic while editing. Null means there is not enough to check. */
export function checkSums(form: EditForm): { itemsGap: number | null; totalGap: number | null } {
  const [subtotal, tax, total] = AMOUNT_FIELDS.map((f) => amount(form[f]));
  const items = form.line_items.reduce((sum, i) => sum + (amount(i.total_price) ?? 0), 0);
  const gap = (value: number) => (Math.abs(value) <= 0.05 ? 0 : Math.round(value * 100) / 100);
  return {
    itemsGap: form.line_items.length && subtotal !== null ? gap(items - subtotal) : null,
    totalGap: subtotal !== null && tax !== null && total !== null ? gap(subtotal + tax - total) : null,
  };
}
