import test from "node:test";
import assert from "node:assert/strict";
import { checkSums, editItem, toCorrection, toEditForm } from "../app/lib/edit-form.ts";

const invoice = {
  invoice_number: "INV-1", invoice_date: "2026-01-15", supplier_name: "Nexus", customer_name: null, currency: "USD",
  subtotal: 300, tax_amount: 0, total_amount: 300,
  line_items: [{ description: "Hosting", quantity: 3, unit_price: 100, total_price: 300 }],
};

test("a document without an extraction gets an empty form", () => {
  const form = toEditForm(null);
  assert.equal(form.invoice_number, "");
  assert.equal(form.total_amount, "");
  assert.deepEqual(form.line_items, []);
});

test("saving an untouched form sends the same values back", () => {
  assert.deepEqual(toCorrection(toEditForm(invoice)), invoice);
});

test("an emptied amount is cleared, not turned into zero", () => {
  assert.equal(toCorrection({ ...toEditForm(invoice), tax_amount: "" }).tax_amount, null);
});

test("changing the quantity recalculates the line total", () => {
  assert.equal(editItem(toEditForm(invoice).line_items[0], "quantity", "2").total_price, "200");
});

test("sums are checked while editing", () => {
  assert.deepEqual(checkSums(toEditForm(invoice)), { itemsGap: 0, totalGap: 0 });
  assert.equal(checkSums({ ...toEditForm(invoice), total_amount: "350" }).totalGap, -50);
  assert.deepEqual(checkSums(toEditForm(null)), { itemsGap: null, totalGap: null });
});
