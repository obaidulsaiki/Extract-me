"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, Upload, X, XCircle } from "lucide-react";
import { api, sendJson } from "../lib/api";

const ACCEPT = ".pdf,.png,.jpg,.jpeg,.tif,.tiff,.xlsx,.xls,.csv";
const PARALLEL_UPLOADS = 3;

interface Item {
  key: number;
  name: string;
  state: "waiting" | "sending" | "reading" | "done" | "failed";
  progress: number;
  documentId?: string;
  jobId?: string;
  error?: string;
}
interface Queued { document_id: string; job_id: string }
interface Job { status: string; progress: number; error_message: string | null }

const STATE_LABEL = { waiting: "Waiting", sending: "Uploading", reading: "Reading", done: "Done", failed: "Failed" };

export function Uploader({ onChange, showSamples }: { onChange: () => void; showSamples: boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const [samples, setSamples] = useState<{ filename: string; title: string }[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const nextKey = useRef(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const update = useCallback((key: number, change: Partial<Item>) => {
    setItems((all) => all.map((i) => (i.key === key ? { ...i, ...change } : i)));
  }, []);

  const start = useCallback(async (entries: { name: string; send: () => Promise<Queued> }[]) => {
    const queue = entries.map((e) => ({ ...e, key: nextKey.current++ }));
    setItems((all) => [...queue.map(({ key, name }): Item => ({ key, name, state: "waiting", progress: 0 })), ...all]);
    const worker = async () => {
      for (let entry = queue.shift(); entry; entry = queue.shift()) {
        update(entry.key, { state: "sending" });
        try {
          const result = await entry.send();
          update(entry.key, { state: "reading", documentId: result.document_id, jobId: result.job_id });
        } catch (e) {
          update(entry.key, { state: "failed", error: (e as Error).message });
        }
        onChange();
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_UPLOADS }, worker));
  }, [onChange, update]);

  const addFiles = (files: FileList | null) => {
    if (!files?.length) return;
    void start(Array.from(files).map((file) => ({
      name: file.name,
      send: () => {
        const form = new FormData();
        form.append("file", file);
        return api<Queued>("documents/upload", { method: "POST", body: form });
      },
    })));
  };

  const reading = items.some((i) => i.state === "reading");
  useEffect(() => {
    if (!reading) return;
    const timer = setInterval(async () => {
      let finished = false;
      await Promise.all(itemsRef.current.filter((i) => i.state === "reading").map(async (item) => {
        const job = await api<Job>(`jobs/${item.jobId}`).catch(() => null);
        if (!job) return;
        if (job.status === "COMPLETED") update(item.key, { state: "done", progress: 1 });
        else if (job.status === "FAILED") update(item.key, { state: "failed", error: job.error_message ?? "The file could not be read." });
        else return update(item.key, { progress: job.progress });
        finished = true;
      }));
      if (finished) onChange();
    }, 1500);
    return () => clearInterval(timer);
  }, [reading, onChange, update]);

  useEffect(() => {
    if (showSamples) api<{ samples: typeof samples }>("sample").then((r) => setSamples(r.samples), () => {});
  }, [showSamples]);

  const finished = items.filter((i) => i.state === "done" || i.state === "failed").length;

  return (
    <section aria-label="Upload documents">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }}
        className={`flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border-2 border-dashed px-5 py-5 transition-colors ${dragging ? "border-palette-teal bg-palette-teal-light" : "border-palette-aqua bg-white"}`}
      >
        <button className="btn btn-primary" onClick={() => input.current?.click()}>
          <Upload className="h-4 w-4" aria-hidden />
          Choose files
        </button>
        <p className="text-palette-muted">
          or drop them here. PDF, photos and scans, Excel and CSV.
        </p>
        <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
        {showSamples && samples.length > 0 && (
          <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 border-t border-palette-line pt-3">
            <span className="text-palette-muted">No files at hand? Try a sample:</span>
            {samples.map((s) => (
              <button
                key={s.filename}
                className="text-palette-teal underline underline-offset-2 hover:text-palette-teal-hover"
                onClick={() => start([{ name: s.filename, send: () => api<Queued>("sample", sendJson("POST", { filename: s.filename })) }])}
              >
                {s.title}
              </button>
            ))}
          </div>
        )}
      </div>

      {items.length > 0 && (
        <div className="panel mt-3">
          <div className="flex items-center justify-between px-4 py-2.5">
            <h2 aria-live="polite">{finished === items.length ? `${items.length} processed` : `Processing ${finished + 1} of ${items.length}`}</h2>
            <button className="btn h-8 px-2.5" disabled={!finished} onClick={() => setItems((all) => all.filter((i) => i.state !== "done" && i.state !== "failed"))}>
              <X className="h-4 w-4" aria-hidden /> Clear finished
            </button>
          </div>
          <ul className="max-h-64 divide-y divide-palette-line overflow-y-auto border-t border-palette-line">
            {items.map((item) => (
              <li key={item.key} className="flex items-center gap-3 px-4 py-2.5">
                {item.state === "done" ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden />
                  : item.state === "failed" ? <XCircle className="h-4 w-4 shrink-0 text-rose-700" aria-hidden />
                  : <Loader2 className={`h-4 w-4 shrink-0 text-palette-teal ${item.state === "waiting" ? "opacity-40" : "animate-spin"}`} aria-hidden />}
                <div className="min-w-0 flex-1">
                  <p className="truncate">{item.name}</p>
                  {item.error && <p className="text-rose-700">{item.error}</p>}
                </div>
                {item.state === "reading" && (
                  <div className="h-1.5 w-28 overflow-hidden rounded-full bg-palette-platinum" role="progressbar" aria-label={`Reading ${item.name}`} aria-valuenow={Math.round(item.progress * 100)}>
                    <div className="h-full bg-palette-teal transition-[width]" style={{ width: `${item.progress * 100}%` }} />
                  </div>
                )}
                {item.state === "done" && item.documentId
                  ? <Link className="font-medium text-palette-teal hover:underline" href={`/documents/${item.documentId}`}>Open</Link>
                  : <span className="text-palette-muted">{STATE_LABEL[item.state]}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
