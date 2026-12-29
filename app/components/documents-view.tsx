"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Search } from "lucide-react";
import { api } from "../lib/api";
import { TAG_LABELS, dateTime, money } from "../lib/format";
import type { DocumentRow, Status } from "../lib/types";
import { StatusLabel, isBusy } from "./status";
import { Uploader } from "./uploader";

const PAGE = 50;
const TABS: { value: Status | ""; label: string }[] = [
  { value: "", label: "All" },
  { value: "REVIEW_REQUIRED", label: "Needs review" },
  { value: "COMPLETED", label: "Checked" },
  { value: "FAILED", label: "Failed" },
];

interface ListReply { total: number; counts: Partial<Record<Status, number>>; documents: DocumentRow[] }

function title(doc: DocumentRow) {
  if (doc.kind === "ledger" || doc.kind === "batch") return `${doc.record_count} invoices in one file`;
  return doc.supplier_name ?? (doc.status === "FAILED" ? "Could not be read" : isBusy(doc.status) ? "Reading…" : "Supplier not found");
}

export function DocumentsView() {
  const [status, setStatus] = useState<Status | "">("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [data, setData] = useState<ListReply | null>(null);
  const [error, setError] = useState("");
  const latest = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const params = new URLSearchParams({ limit: String(limit) });
    if (status) params.set("status", status);
    try {
      const list = await api<ListReply>(`documents?${params}`);
      if (search) {
        params.set("q", search);
        params.set("limit", "50");
        const found = await api<{ count: number; results: DocumentRow[] }>(`search?${params}`);
        list.documents = found.results;
        list.total = found.count;
      }
      // Ignore replies that arrive after a newer request
      if (request === latest.current) {
        setData(list);
        setError("");
      }
    } catch (e) {
      if (request === latest.current) setError((e as Error).message);
    }
  }, [status, search, limit]);

  useEffect(() => { void load(); }, [load]);

  const busy = Boolean(data?.counts.QUEUED || data?.counts.PROCESSING);
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [busy, load]);

  const all = Object.values(data?.counts ?? {}).reduce((sum, n) => sum + n, 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1>Documents</h1>
        {all > 0 && (
          <a className="btn" href={`/api/export.csv${status ? `?status=${status}` : ""}`} download>
            <Download className="h-4 w-4" aria-hidden />
            Export CSV
          </a>
        )}
      </div>

      <Uploader onChange={load} showSamples={data !== null && all === 0} />

      <section className="panel" aria-label="Processed documents">
        <div className="flex flex-wrap items-center gap-3 border-b border-palette-line px-4 pt-3">
          <div className="-mb-px flex gap-5 self-end overflow-x-auto" role="group" aria-label="Filter by status">
            {TABS.map((tab) => (
              <button
                key={tab.value}
                aria-pressed={status === tab.value}
                onClick={() => { setStatus(tab.value); setLimit(PAGE); }}
                className={`whitespace-nowrap border-b-2 pb-2.5 pt-1 ${status === tab.value ? "border-palette-teal font-semibold" : "border-transparent text-palette-muted hover:text-palette-navy"}`}
              >
                {tab.label} <span className="tabular-nums text-palette-muted">{tab.value ? data?.counts[tab.value] ?? 0 : all}</span>
              </button>
            ))}
          </div>
          <label className="relative mb-3 ml-auto w-full sm:w-72">
            <span className="sr-only">Search documents</span>
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-palette-muted" aria-hidden />
            <input className="input pl-8" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Supplier, number or any words inside" />
          </label>
        </div>

        {error ? (
          <div className="px-4 py-12 text-center">
            <p role="alert" className="text-rose-700">{error}</p>
            <button className="btn mt-4" onClick={load}>Try again</button>
          </div>
        ) : !data ? (
          <p className="px-4 py-12 text-center text-palette-muted">Loading documents…</p>
        ) : data.documents.length === 0 ? (
          <p className="px-4 py-12 text-center text-palette-muted">
            {search ? `Nothing matches “${search}”.` : status ? "No documents have this status." : "Upload your first invoice to get started."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-palette-line">
                <tr>
                  <th className="th">Supplier</th>
                  <th className="th hidden md:table-cell">Invoice</th>
                  <th className="th text-right">Total</th>
                  <th className="th hidden sm:table-cell">Status</th>
                  <th className="th hidden lg:table-cell">Added</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-palette-line">
                {data.documents.map((doc) => (
                  <tr key={doc.id} className="relative hover:bg-palette-aqua-tint">
                    <td className="td max-w-xs">
                      {/* The link covers the row, so the whole row is clickable and still a real link */}
                      <Link href={`/documents/${doc.id}`} className="block truncate font-medium after:absolute after:inset-0">{title(doc)}</Link>
                      <span className="block truncate text-palette-muted">{doc.filename}</span>
                      <span className="mt-1 block sm:hidden"><StatusLabel status={doc.status} /></span>
                    </td>
                    <td className="td hidden md:table-cell">
                      {doc.invoice_number ?? "–"}
                      <span className="block text-palette-muted">{doc.invoice_date}</span>
                    </td>
                    <td className="td amount font-medium">{money(doc.total_amount, doc.currency)}</td>
                    <td className="td hidden sm:table-cell">
                      <StatusLabel status={doc.status} />
                      <span className="block max-w-[16rem] truncate text-palette-muted">
                        {doc.status === "FAILED" ? doc.error_message : doc.status === "REVIEW_REQUIRED" && (doc.error_tags ?? []).map((t) => TAG_LABELS[t] ?? t).slice(0, 2).join(", ")}
                      </span>
                    </td>
                    <td className="td hidden whitespace-nowrap text-palette-muted lg:table-cell">{dateTime(doc.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && !search && data.documents.length < data.total && (
          <div className="border-t border-palette-line p-3 text-center">
            <button className="btn" onClick={() => setLimit((n) => Math.min(500, n + PAGE))} disabled={limit >= 500}>
              {limit >= 500 ? "Use search to find older documents" : "Show more"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
