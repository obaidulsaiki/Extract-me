"use client";

import React, { useState, useRef } from "react";
import {
  Upload,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Layers,
  Table as TableIcon,
  Code2,
  RefreshCw,
  Info
} from "lucide-react";

interface TableData {
  sheet_or_page: string;
  headers: string[];
  rows: any[][];
  row_count: number;
}

interface PageContent {
  page_number: number;
  text: string;
  tables: TableData[];
  image_count: number;
  is_scanned: boolean;
  confidence: number;
}

interface DocumentParseResult {
  filename: string;
  file_type: string;
  total_pages: number;
  text_length: number;
  status: "success" | "corrupted" | "error";
  error?: string | null;
  pages: PageContent[];
  raw_metadata: Record<string, any>;
}

export default function DocumentIntelligenceDashboard() {
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [result, setResult] = useState<DocumentParseResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"text" | "tables" | "raw">("text");
  const [selectedSheetIndex, setSelectedSheetIndex] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setErrorMessage(null);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setFile(e.dataTransfer.files[0]);
      setErrorMessage(null);
    }
  };

  const handleUploadAndParse = async () => {
    if (!file) return;

    setIsUploading(true);
    setErrorMessage(null);
    setResult(null);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        setErrorMessage(data.error || "Failed to process document.");
      } else {
        setResult(data);
        if (data.status === "corrupted" || data.status === "error") {
          setErrorMessage(data.error || "Document parsing reported corruption.");
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Network error communicating with upload API.");
    } finally {
      setIsUploading(false);
    }
  };

  const allTables = result?.pages.flatMap((p) => p.tables) || [];

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border border-slate-800 rounded-2xl p-6 md:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-white tracking-tight">Document Ingestion & Multi-Format Parsing</h2>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              High-speed text extraction for digital PDFs, OCR for scanned documents/images, and structured multi-sheet table extraction for Excel and CSVs.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 bg-slate-800 border border-slate-700 text-xs text-slate-300 rounded-lg">
              Phase 1 Ingestion
            </span>
            <span className="px-3 py-1 bg-indigo-500/10 border border-indigo-500/30 text-xs text-indigo-300 font-mono rounded-lg">
              PyMuPDF + Pandas + FastAPI
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Upload Column */}
        <div className="lg:col-span-5 space-y-6">
          <div
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            className="border-2 border-dashed border-slate-800 hover:border-indigo-500/50 bg-slate-900/50 hover:bg-slate-900/80 transition-all rounded-2xl p-8 text-center cursor-pointer group flex flex-col items-center justify-center min-h-[260px]"
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              className="hidden"
              accept=".pdf,.jpg,.jpeg,.png,.tiff,.tif,.xlsx,.xls,.csv"
            />
            <div className="w-14 h-14 rounded-full bg-indigo-600/10 text-indigo-400 border border-indigo-500/20 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
              <Upload className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-200">
              {file ? file.name : "Click to select or drag & drop files"}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Supports PDF, JPG, PNG, TIFF, XLSX, XLS, and CSV (up to 100MB)
            </p>
            {file && (
              <div className="mt-3 inline-flex items-center gap-2 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full font-mono">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {(file.size / 1024).toFixed(1)} KB selected
              </div>
            )}
          </div>

          <button
            onClick={handleUploadAndParse}
            disabled={!file || isUploading}
            className="w-full py-3.5 px-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-sm rounded-xl transition-all shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-2"
          >
            {isUploading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Parsing document...
              </>
            ) : (
              <>
                <FileText className="w-4 h-4" />
                Parse & Extract Content
              </>
            )}
          </button>

          {/* Formats Supported */}
          <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4">
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Supported Formats</h4>
            <div className="grid grid-cols-3 gap-2">
              <div className="flex items-center gap-2 p-2 rounded-lg bg-slate-800/40 border border-slate-700/40 text-xs text-slate-300">
                <FileText className="w-3.5 h-3.5 text-red-400" />
                <span>PDF (Digital)</span>
              </div>
              <div className="flex items-center gap-2 p-2 rounded-lg bg-slate-800/40 border border-slate-700/40 text-xs text-slate-300">
                <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                <span>OCR Images</span>
              </div>
              <div className="flex items-center gap-2 p-2 rounded-lg bg-slate-800/40 border border-slate-700/40 text-xs text-slate-300">
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                <span>Excel / CSV</span>
              </div>
            </div>
          </div>
        </div>

        {/* Results Column */}
        <div className="lg:col-span-7">
          {errorMessage && (
            <div className="mb-6 p-4 rounded-xl bg-red-950/40 border border-red-800 text-red-300 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div>
                <h5 className="text-sm font-semibold text-red-200">Parsing Issue Detected</h5>
                <p className="text-xs text-red-300/90 mt-1">{errorMessage}</p>
              </div>
            </div>
          )}

          {result ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              {/* Result Header */}
              <div className="p-5 border-b border-slate-800 bg-slate-900/90 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center font-bold">
                    {result.file_type.toUpperCase().replace(".", "")}
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">{result.filename}</h3>
                    <p className="text-xs text-slate-400">
                      {result.total_pages} {result.total_pages === 1 ? "page/sheet" : "pages/sheets"} · {result.text_length.toLocaleString()} characters
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                      result.status === "success"
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                        : "bg-red-500/10 text-red-400 border-red-500/20"
                    }`}
                  >
                    {result.status.toUpperCase()}
                  </span>
                </div>
              </div>

              {/* Tabs */}
              <div className="flex border-b border-slate-800 px-4 bg-slate-900/40">
                <button
                  onClick={() => setActiveTab("text")}
                  className={`flex items-center gap-2 py-3 px-4 text-xs font-medium border-b-2 transition-colors ${
                    activeTab === "text"
                      ? "border-indigo-500 text-indigo-400"
                      : "border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Text Content ({result.pages.length})
                </button>
                <button
                  onClick={() => setActiveTab("tables")}
                  className={`flex items-center gap-2 py-3 px-4 text-xs font-medium border-b-2 transition-colors ${
                    activeTab === "tables"
                      ? "border-indigo-500 text-indigo-400"
                      : "border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <TableIcon className="w-3.5 h-3.5" />
                  Tables ({allTables.length})
                </button>
                <button
                  onClick={() => setActiveTab("raw")}
                  className={`flex items-center gap-2 py-3 px-4 text-xs font-medium border-b-2 transition-colors ${
                    activeTab === "raw"
                      ? "border-indigo-500 text-indigo-400"
                      : "border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  Raw JSON
                </button>
              </div>

              {/* Tab Contents */}
              <div className="p-6">
                {activeTab === "text" && (
                  <div className="space-y-6 max-h-[500px] overflow-y-auto pr-2">
                    {result.pages.map((p) => (
                      <div key={p.page_number} className="bg-slate-950 rounded-xl border border-slate-800/80 p-4">
                        <div className="flex items-center justify-between border-b border-slate-800/80 pb-2 mb-3">
                          <span className="text-xs font-semibold text-indigo-400">Page {p.page_number}</span>
                          <span className="text-[11px] text-slate-500 font-mono">
                            {p.is_scanned ? "Scanned (OCR)" : "Digital Native"} · Conf: {(p.confidence * 100).toFixed(1)}%
                          </span>
                        </div>
                        <pre className="text-xs text-slate-300 font-mono whitespace-pre-wrap leading-relaxed">
                          {p.text || "(No printable text extracted on this page)"}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}

                {activeTab === "tables" && (
                  <div>
                    {allTables.length > 0 ? (
                      <div className="space-y-4">
                        {allTables.length > 1 && (
                          <div className="flex gap-2 pb-2 overflow-x-auto">
                            {allTables.map((t, idx) => (
                              <button
                                key={idx}
                                onClick={() => setSelectedSheetIndex(idx)}
                                className={`text-xs px-3 py-1.5 rounded-lg border transition-all ${
                                  selectedSheetIndex === idx
                                    ? "bg-indigo-600 border-indigo-500 text-white font-medium"
                                    : "bg-slate-800/40 border-slate-700/60 text-slate-400 hover:text-slate-200"
                                }`}
                              >
                                {t.sheet_or_page} ({t.row_count} rows)
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950">
                          <table className="w-full text-left text-xs text-slate-300">
                            <thead className="bg-slate-900 border-b border-slate-800 text-slate-400 font-semibold">
                              <tr>
                                {allTables[selectedSheetIndex]?.headers.map((h, i) => (
                                  <th key={i} className="px-4 py-2.5">
                                    {h || `Col ${i + 1}`}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                              {allTables[selectedSheetIndex]?.rows.slice(0, 100).map((row, rIdx) => (
                                <tr key={rIdx} className="hover:bg-slate-900/30">
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx} className="px-4 py-2">
                                      {String(cell)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : (
                      <div className="text-center py-12 text-slate-500 text-xs">
                        No structured tables or spreadsheet sheets detected in this document.
                      </div>
                    )}
                  </div>
                )}

                {activeTab === "raw" && (
                  <pre className="p-4 rounded-xl bg-slate-950 border border-slate-800/80 text-xs font-mono text-emerald-400 max-h-[500px] overflow-auto">
                    {JSON.stringify(result, null, 2)}
                  </pre>
                )}
              </div>
            </div>
          ) : (
            <div className="h-full min-h-[340px] border border-slate-800/60 rounded-2xl bg-slate-900/20 flex flex-col items-center justify-center text-center p-8">
              <Layers className="w-10 h-10 text-slate-700 mb-3" />
              <h4 className="text-sm font-semibold text-slate-400">No document parsed yet</h4>
              <p className="text-xs text-slate-500 max-w-sm mt-1">
                Select a PDF invoice, scanned image, or spreadsheet from the left panel to test the end-to-end ingestion pipeline.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
