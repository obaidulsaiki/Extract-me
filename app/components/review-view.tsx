"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { api, sendJson } from "../lib/api";
import { type EditForm, type FormItem, checkSums, editItem, toCorrection, toEditForm } from "../lib/edit-form";
import { FIELD_LABELS, dateTime, fileSize, money } from "../lib/format";
import type { AuditEntry, DocumentDetail, Extraction } from "../lib/types";
import { ConfirmDialog } from "./confirm-dialog";
import { StatusLabel, isBusy } from "./status";
import { useToast } from "./toast";

const PREVIEWABLE = [".pdf", ".png", ".jpg", ".jpeg"];
const LOW_CONFIDENCE = 0.5;

function Original({ doc }: { doc: DocumentDetail }) {
  const canPreview = doc.has_file && PREVIEWABLE.includes(doc.file_type);
  const [view, setView] = useState<"file" | "text">(canPreview ? "file" : "text");
  const source = `/api/documents/${doc.id}/file`;
  return (
    <section className="panel flex h-[60vh] flex-col overflow-hidden xl:sticky xl:top-6 xl:h-[calc(100vh-3rem)]" aria-label="Original document">
      <div className="flex items-center gap-4 border-b border-palette-line px-4 py-2.5">
        {(["file", "text"] as const).map((v) => (
          <button key={v} disabled={v === "file" && !canPreview} aria-pressed={view === v} onClick={() => setView(v)}
            className={view === v ? "font-semibold" : "text-palette-muted enabled:hover:text-palette-navy disabled:opacity-50"}>
            {v === "file" ? "Original" : "Text that was read"}
          </button>
        ))}
        {doc.has_file && <a href={source} download={doc.filename} className="ml-auto text-palette-teal hover:underline">Download</a>}
      </div>
      {view === "file" ? (
        doc.file_type === ".pdf"
          ? <iframe src={`${source}#navpanes=0&view=FitH`} title={`Preview of ${doc.filename}`} className="w-full flex-1" />
          // eslint-disable-next-line @next/next/no-img-element
          : <div className="flex-1 overflow-auto bg-palette-platinum p-4"><img src={source} alt={`Scan of ${doc.filename}`} className="mx-auto max-w-full" /></div>
      ) : (
        <pre className="flex-1 overflow-auto whitespace-pre-wrap p-4 text-[13px] leading-relaxed">{doc.raw_text || "No text was read from this file."}</pre>
      )}
    </section>
  );
}

function Checks({ doc }: { doc: DocumentDetail }) {
  const rules = doc.validation?.rules ?? [];
  const failed = rules.filter((r) => !r.passed);
  const passed = rules.length - failed.length;
  const notes = doc.extraction?.notes ?? [];
  if (!rules.length) return null;
  return (
    <section className={`rounded-lg border px-4 py-3 ${failed.length ? "border-amber-300 bg-amber-50" : "border-emerald-200 bg-emerald-50"}`} aria-label="Checks">
      <h2>{failed.length ? `${failed.length} thing${failed.length > 1 ? "s" : ""} to check` : `All ${passed} checks passed`}</h2>
      {failed.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {failed.map((rule, i) => (
            <li key={i} className="flex gap-2">
              <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${rule.severity === "CRITICAL" ? "text-rose-700" : "text-amber-700"}`} aria-hidden />
              {rule.message}
            </li>
          ))}
        </ul>
      )}
      {notes.map((note, i) => <p key={i} className="mt-2 text-palette-muted">{note}</p>)}
      {failed.length > 0 && passed > 0 && <p className="mt-2 text-palette-muted">{passed} other checks passed.</p>}
    </section>
  );
}

function Records({ extraction }: { extraction: Extraction }) {
  const [shown, setShown] = useState(100);
  return (
    <section className="panel" aria-label="Invoices in this file">
      <h2 className="px-4 py-3">{extraction.records.length} invoices in this file</h2>
      <div className="overflow-x-auto border-t border-palette-line">
        <table className="w-full">
          <thead><tr><th className="th">Invoice</th><th className="th">Supplier</th><th className="th">Date</th><th className="th text-right">Total</th></tr></thead>
          <tbody className="divide-y divide-palette-line">
            {extraction.records.slice(0, shown).map((r, i) => (
              <tr key={i}>
                <td className="td">{r.invoice_number ?? "–"}<span className="block text-palette-muted">{r.source}</span></td>
                <td className="td">{r.supplier_name ?? "–"}</td>
                <td className="td whitespace-nowrap">{r.invoice_date ?? "–"}</td>
                <td className="td amount">{money(r.total_amount, r.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown < extraction.records.length && <div className="border-t border-palette-line p-3 text-center"><button className="btn" onClick={() => setShown((n) => n + 200)}>Show more</button></div>}
    </section>
  );
}

function Gap({ gap, ok, off, currency }: { gap: number | null; ok: string; off: string; currency: string }) {
  if (gap === null) return null;
  return gap === 0
    ? <p className="flex items-center gap-1.5 text-emerald-700"><Check className="h-4 w-4" aria-hidden />{ok}</p>
    : <p className="flex items-center gap-1.5 text-amber-800"><AlertTriangle className="h-4 w-4" aria-hidden />{off} by {money(Math.abs(gap), currency || null)}</p>;
}

function Fields({ form, setForm, extraction }: { form: EditForm; setForm: (form: EditForm) => void; extraction: Extraction }) {
  const sums = checkSums(form);
  const field = (name: keyof Omit<EditForm, "line_items">, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => {
    const score = extraction.confidence_scores[name];
    const hint = !form[name] && score === 0 ? "Not found" : score !== undefined && score > 0 && score < LOW_CONFIDENCE ? "Hard to read, please check" : "";
    return (
      <label className="block">
        <span className="mb-1 flex justify-between gap-2"><span className="font-medium">{FIELD_LABELS[name]}</span>{hint && <span className="text-amber-800">{hint}</span>}</span>
        <input className={`input ${hint ? "border-amber-500" : ""} ${props.type === "number" ? "amount" : ""}`} value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} {...props} />
      </label>
    );
  };
  const setItem = (index: number, item: FormItem) => setForm({ ...form, line_items: form.line_items.map((old, i) => (i === index ? item : old)) });
  const number = { type: "number", step: "any" };

  return (
    <section className="panel space-y-5 p-4" aria-label="Invoice details">
      <div className="grid gap-4 sm:grid-cols-2">
        {field("supplier_name")}
        {field("customer_name")}
        {field("invoice_number")}
        {field("invoice_date", { placeholder: "YYYY-MM-DD" })}
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2>Line items</h2>
          <button className="btn h-8 px-2.5" onClick={() => setForm({ ...form, line_items: [...form.line_items, { description: "", quantity: "1", unit_price: "", total_price: "" }] })}>
            <Plus className="h-4 w-4" aria-hidden /> Add item
          </button>
        </div>
        {form.line_items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[28rem]">
              <thead><tr className="text-left text-xs text-palette-muted">
                <th className="pb-1 font-medium">Description</th><th className="w-[4.5rem] pb-1 text-right font-medium">Quantity</th>
                <th className="w-24 pb-1 text-right font-medium">Unit price</th><th className="w-24 pb-1 text-right font-medium">Total</th><th className="w-9" />
              </tr></thead>
              <tbody>
                {form.line_items.map((item, i) => (
                  <tr key={i}>
                    {(["description", "quantity", "unit_price", "total_price"] as const).map((name) => (
                      <td key={name} className="py-0.5 pr-1.5">
                        <input aria-label={`${name.replace("_", " ")} of item ${i + 1}`} className={`input ${name === "description" ? "" : "amount"}`} value={item[name]}
                          {...(name === "description" ? {} : number)} onChange={(e) => setItem(i, editItem(item, name, e.target.value))} />
                      </td>
                    ))}
                    <td><button aria-label={`Remove item ${i + 1}`} className="p-2 text-palette-muted hover:text-rose-700" onClick={() => setForm({ ...form, line_items: form.line_items.filter((_, n) => n !== i) })}><X className="h-4 w-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid gap-4 border-t border-palette-line pt-4 sm:grid-cols-4">
        {field("subtotal", number)}
        {field("tax_amount", number)}
        {field("total_amount", number)}
        {field("currency", { maxLength: 3, placeholder: "USD" })}
      </div>
      <div className="space-y-1" aria-live="polite">
        <Gap gap={sums.itemsGap} ok="Line items add up to the subtotal" off="Line items differ from the subtotal" currency={form.currency} />
        <Gap gap={sums.totalGap} ok="Subtotal and tax add up to the total" off="Subtotal plus tax differs from the total" currency={form.currency} />
      </div>
    </section>
  );
}

function History({ entries }: { entries: AuditEntry[] }) {
  if (!entries.length) return null;
  const describe = (e: AuditEntry) => {
    if (e.action === "APPROVAL") return "approved this document";
    const label = FIELD_LABELS[e.field_name] ?? e.field_name;
    const change = e.field_name === "line_items" ? "" : ` from “${e.old_value === "None" ? "empty" : e.old_value}” to “${e.new_value === "None" ? "empty" : e.new_value}”`;
    return `${e.action === "REPROCESS" ? "reprocessing changed" : "changed"} ${label.toLowerCase()}${change}`;
  };
  return (
    <section className="panel p-4" aria-label="History">
      <h2>History</h2>
      <ul className="mt-2 max-h-60 space-y-2 overflow-y-auto">
        {entries.map((e) => (
          <li key={e.id} className="break-words">
            {e.action !== "REPROCESS" && <span className="font-medium">{e.performed_by} </span>}{describe(e)}
            <span className="block text-palette-muted">{dateTime(e.timestamp)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ReviewView({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [form, setForm] = useState<EditForm>(toEditForm(null));
  const [error, setError] = useState("");
  const [working, setWorking] = useState<"" | "save" | "approve" | "reprocess">("");
  const [confirming, setConfirming] = useState<"" | "delete" | "reprocess">("");

  const show = useCallback((next: DocumentDetail) => {
    setDoc(next);
    setForm(toEditForm(next.extraction));
  }, []);
  const load = useCallback(async () => {
    try {
      show(await api<DocumentDetail>(`documents/${id}`));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id, show]);
  useEffect(() => { void load(); }, [load]);

  const busy = doc ? isBusy(doc.status) : false;
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  }, [busy, load]);

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(toEditForm(doc?.extraction)), [form, doc]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function run(name: typeof working, action: () => Promise<void>) {
    setWorking(name);
    try {
      await action();
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setWorking("");
    }
  }
  const save = () => run("save", async () => {
    const { document } = await api<{ document: DocumentDetail }>(`documents/${id}/correct`, sendJson("PUT", toCorrection(form)));
    show({ ...document, has_file: doc!.has_file });
    toast("success", document.status === "COMPLETED" ? "Saved. Every check passes." : "Saved. Some checks still need attention.");
  });
  const approve = () => run("approve", async () => {
    await api(`documents/${id}/approve`, sendJson("POST", {}));
    toast("success", "Approved.");
    await load();
  });
  const reprocess = () => run("reprocess", async () => {
    setConfirming("");
    await api(`documents/${id}/reprocess`, { method: "POST" });
    await load();
  });
  const remove = () => run("", async () => {
    setConfirming("");
    await api(`documents/${id}`, { method: "DELETE" });
    toast("success", `${doc!.filename} was deleted.`);
    router.push("/");
  });

  const back = <Link href="/" className="inline-flex items-center gap-1.5 text-palette-teal hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden /> Documents</Link>;
  if (error) return <div className="mx-auto max-w-lg space-y-4 py-16">{back}<p role="alert">{error}</p><button className="btn" onClick={load}>Try again</button></div>;
  if (!doc) return <p className="py-16 text-center text-palette-muted">Loading document…</p>;

  // Reprocessing replaces manual work, so ask first when there is any
  const hasEdits = dirty || doc.audit_logs.some((e) => e.action === "CORRECTION");

  return (
    <div className="mx-auto max-w-[100rem] space-y-5">
      {back}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="break-words">{doc.extraction?.supplier_name ?? doc.filename}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-palette-muted">
            <StatusLabel status={doc.status} />
            <span className="break-all">{doc.filename}</span>
            <span>{fileSize(doc.file_size)}</span>
            <span>{doc.total_pages} {doc.total_pages === 1 ? "page" : "pages"}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-danger" onClick={() => setConfirming("delete")}><Trash2 className="h-4 w-4" aria-hidden />Delete</button>
          <button className="btn" disabled={busy || working !== ""} onClick={() => (hasEdits ? setConfirming("reprocess") : reprocess())}><RefreshCw className="h-4 w-4" aria-hidden />Read again</button>
          {doc.status === "REVIEW_REQUIRED" && <button className="btn" disabled={dirty || working !== ""} title={dirty ? "Save your changes first" : undefined} onClick={approve}><Check className="h-4 w-4" aria-hidden />Approve</button>}
          {doc.extraction?.kind === "invoice" && <button className="btn btn-primary" disabled={!dirty || busy || working !== ""} onClick={save}>{working === "save" ? "Saving…" : "Save changes"}</button>}
        </div>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Original key={String(doc.has_file)} doc={doc} />
        <div className="min-w-0 space-y-5">
          {doc.status === "FAILED" && <div role="alert" className="rounded-lg border border-rose-300 bg-rose-50 px-4 py-3"><h2>This file could not be read</h2><p className="mt-1">{doc.error_message}</p></div>}
          {busy ? (
            <div className="panel px-4 py-12 text-center text-palette-muted">Reading the document. This page updates by itself.</div>
          ) : doc.extraction && (
            <>
              <Checks doc={doc} />
              {doc.extraction.kind === "invoice" ? <Fields form={form} setForm={setForm} extraction={doc.extraction} /> : <Records extraction={doc.extraction} />}
            </>
          )}
          <History entries={doc.audit_logs} />
        </div>
      </div>

      {confirming === "delete" && <ConfirmDialog title={`Delete ${doc.filename}?`} body="The file, its extracted data and its history are removed for good." action="Delete" onConfirm={remove} onClose={() => setConfirming("")} />}
      {confirming === "reprocess" && <ConfirmDialog title="Replace your corrections?" body="Reading the file again overwrites values that were typed in by hand. The old values stay in the history." action="Read again" onConfirm={reprocess} onClose={() => setConfirming("")} />}
    </div>
  );
}
