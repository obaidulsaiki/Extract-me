"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { api, sendJson } from "../lib/api";
import { money } from "../lib/format";
import type { DocumentRow, Reconciliation } from "../lib/types";

const RESULT = {
  matched: { label: "Matches", color: "text-emerald-700" },
  mismatch: { label: "Differs", color: "text-amber-800" },
  missing_in_target: { label: "Missing on the right", color: "text-rose-700" },
  missing_in_source: { label: "Missing on the left", color: "text-rose-700" },
};

export function ReconcileView() {
  const [documents, setDocuments] = useState<DocumentRow[] | null>(null);
  const [left, setLeft] = useState("");
  const [right, setRight] = useState("");
  const [result, setResult] = useState<Reconciliation | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ documents: DocumentRow[] }>("documents?limit=500").then(
      (r) => setDocuments(r.documents.filter((d) => d.status === "COMPLETED" || d.status === "REVIEW_REQUIRED")),
      (e: Error) => setError(e.message),
    );
  }, []);

  async function compare(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      setResult(await api<Reconciliation>("reconcile", sendJson("POST", { invoice_doc_id: left, statement_doc_id: right })));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const picker = (label: string, value: string, set: (id: string) => void, other: string) => (
    <label className="block min-w-0 flex-1">
      <span className="mb-1 block font-medium">{label}</span>
      <select className="input" value={value} onChange={(e) => { set(e.target.value); setResult(null); }} required>
        <option value="">Choose a document</option>
        {documents?.filter((d) => d.id !== other).map((d) => (
          <option key={d.id} value={d.id}>{d.filename}{d.supplier_name ? ` (${d.supplier_name})` : d.record_count ? ` (${d.record_count} invoices)` : ""}</option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1>Reconcile</h1>
        <p className="mt-1 max-w-2xl text-palette-muted">Compare an invoice with a ledger, a statement or another invoice. Every invoice is looked up by number, then its total, supplier, date and tax are compared.</p>
      </div>

      <form onSubmit={compare} className="panel flex flex-col gap-4 p-4 md:flex-row md:items-end">
        {picker("Invoice", left, setLeft, right)}
        {picker("Ledger or statement", right, setRight, left)}
        <button className="btn btn-primary" disabled={busy || !left || !right}>{busy ? "Comparing…" : "Compare"}</button>
      </form>
      {documents && documents.length < 2 && <p className="text-palette-muted">You need at least two processed documents to compare.</p>}
      {error && <p role="alert" className="text-rose-700">{error}</p>}

      {result && (
        <section className="panel" aria-live="polite">
          <div className="flex items-center gap-3 px-4 py-4">
            {result.is_reconciled ? <CheckCircle2 className="h-6 w-6 text-emerald-700" aria-hidden /> : <AlertTriangle className="h-6 w-6 text-amber-700" aria-hidden />}
            <h2>{result.is_reconciled
              ? "Everything matches"
              : result.records.length === 1 ? "This invoice does not match" : `${result.records.filter((r) => r.status !== "matched").length} of ${result.records.length} invoices do not match`}</h2>
          </div>
          <div className="overflow-x-auto border-t border-palette-line">
            <table className="w-full">
              <thead><tr>
                <th className="th">Invoice</th><th className="th max-w-[12rem] truncate text-right">{result.source_doc}</th>
                <th className="th max-w-[12rem] truncate text-right">{result.target_doc}</th><th className="th">Result</th>
              </tr></thead>
              <tbody className="divide-y divide-palette-line">
                {result.records.map((r, i) => (
                  <tr key={i}>
                    <td className="td">{r.invoice_number ?? "–"}<span className="block text-palette-muted">{r.supplier_name}</span></td>
                    <td className="td amount">{money(r.source_total)}</td>
                    <td className="td amount">{money(r.target_total)}</td>
                    <td className="td"><span className={`font-medium ${RESULT[r.status].color}`}>{RESULT[r.status].label}</span>
                      {r.discrepancies.map((d, n) => <span key={n} className="block text-palette-muted">{d}</span>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
