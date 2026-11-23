"use client";

import React, { useState, useEffect, useRef } from "react";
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
  Search,
  Check,
  Edit3,
  Save,
  Clock,
  Filter,
  Eye,
  ArrowRight,
  ShieldAlert,
  SlidersHorizontal
} from "lucide-react";

interface DocumentItem {
  id: string;
  filename: string;
  file_type: string;
  file_size: number;
  status: string;
  total_pages: number;
  created_at: string;
}

interface ValidationRule {
  rule_name: string;
  passed: boolean;
  severity: "CRITICAL" | "WARNING" | "INFO";
  message: string;
  expected?: any;
  actual?: any;
  field?: string;
}

interface ValidationData {
  is_valid: boolean;
  requires_manual_review: boolean;
  error_tags: string[];
  rules: ValidationRule[];
}

interface ExtractionData {
  invoice_number?: string;
  invoice_date?: string;
  supplier_name?: string;
  customer_name?: string;
  currency?: string;
  subtotal?: number;
  tax_amount?: number;
  total_amount?: number;
  line_items?: Array<{ description: string; quantity: number; unit_price: number; total_price: number }>;
  confidence_scores?: Record<string, number>;
  missing_fields?: string[];
}

interface DocumentDetail extends DocumentItem {
  raw_text?: string;
  extraction?: ExtractionData;
  validation?: ValidationData;
}

export default function EnterpriseDocumentIntelligence() {
  const [currentView, setCurrentView] = useState<"upload" | "documents" | "inspector" | "search">("upload");
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [docDetail, setDocDetail] = useState<DocumentDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobProgress, setJobProgress] = useState<number>(0);
  const [jobStatus, setJobStatus] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Correction form state
  const [editForm, setEditForm] = useState<ExtractionData>({});
  const [isSavingCorrection, setIsSavingCorrection] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Poll for documents list
  const fetchDocuments = async () => {
    try {
      const res = await fetch("/api/documents");
      if (res.ok) {
        const data = await res.json();
        setDocuments(data.documents || []);
      }
    } catch (e) {
      console.error("Failed to load documents", e);
    }
  };

  useEffect(() => {
    fetchDocuments();
  }, [currentView]);

  // Load document detail when selected
  const loadDocumentDetail = async (id: string) => {
    setIsLoadingDetail(true);
    setSaveSuccessMsg(null);
    try {
      const res = await fetch(`/api/documents/${id}`);
      if (res.ok) {
        const data = await res.json();
        setDocDetail(data);
        setSelectedDocId(id);
        if (data.extraction) {
          setEditForm({ ...data.extraction });
        }
        setCurrentView("inspector");
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoadingDetail(false);
    }
  };

  // Job status polling
  useEffect(() => {
    if (!activeJobId) return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/jobs/${activeJobId}`);
        if (res.ok) {
          const job = await res.json();
          setJobProgress(job.progress || 0);
          setJobStatus(job.status || "PROCESSING");

          if (job.status === "COMPLETED" || job.status === "FAILED") {
            clearInterval(interval);
            setActiveJobId(null);
            fetchDocuments();
            if (job.status === "COMPLETED" && job.document_id) {
              loadDocumentDetail(job.document_id);
            }
          }
        }
      } catch (err) {
        console.error("Error polling job", err);
      }
    }, 1500);

    return () => clearInterval(interval);
  }, [activeJobId]);

  const handleUploadSubmit = async () => {
    if (!selectedFile) return;
    setIsUploading(true);
    setJobProgress(0.05);
    setJobStatus("QUEUED");

    const formData = new FormData();
    formData.append("file", selectedFile);

    try {
      const res = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (res.ok && data.job_id) {
        setActiveJobId(data.job_id);
        setSelectedFile(null);
      } else {
        alert(data.error || "Upload failed");
      }
    } catch (err: any) {
      alert("Network error: " + err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveCorrection = async () => {
    if (!selectedDocId) return;
    setIsSavingCorrection(true);
    setSaveSuccessMsg(null);
    try {
      const res = await fetch(`/api/documents/${selectedDocId}/correct`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (res.ok && data.document) {
        setDocDetail(data.document);
        setSaveSuccessMsg("Corrections saved and business rules re-validated!");
        fetchDocuments();
      } else {
        alert(data.error || "Failed to save correction");
      }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsSavingCorrection(false);
    }
  };

  const handleSearch = async () => {
    setIsSearching(true);
    try {
      const url = new URL("/api/search", window.location.origin);
      if (searchQuery) url.searchParams.set("q", searchQuery);
      if (statusFilter) url.searchParams.set("status", statusFilter);

      const res = await fetch(url.toString());
      if (res.ok) {
        const data = await res.json();
        setSearchResults(data.results || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between border-b border-slate-800 pb-4 gap-4">
        <div className="flex items-center space-x-2">
          <button
            onClick={() => setCurrentView("upload")}
            className={`px-4 py-2 text-xs font-semibold rounded-xl transition-all ${
              currentView === "upload"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                : "bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800"
            }`}
          >
            <Upload className="w-3.5 h-3.5 inline mr-1.5" />
            Upload & Ingest
          </button>
          <button
            onClick={() => {
              setCurrentView("documents");
              fetchDocuments();
            }}
            className={`px-4 py-2 text-xs font-semibold rounded-xl transition-all ${
              currentView === "documents"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                : "bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800"
            }`}
          >
            <Layers className="w-3.5 h-3.5 inline mr-1.5" />
            Queue & Documents ({documents.length})
          </button>
          <button
            onClick={() => setCurrentView("search")}
            className={`px-4 py-2 text-xs font-semibold rounded-xl transition-all ${
              currentView === "search"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                : "bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800"
            }`}
          >
            <Search className="w-3.5 h-3.5 inline mr-1.5" />
            Hybrid Search
          </button>
          {docDetail && (
            <button
              onClick={() => setCurrentView("inspector")}
              className={`px-4 py-2 text-xs font-semibold rounded-xl transition-all ${
                currentView === "inspector"
                  ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                  : "bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800"
              }`}
            >
              <Eye className="w-3.5 h-3.5 inline mr-1.5" />
              Inspector ({docDetail.filename})
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400 font-mono">
          <Clock className="w-3.5 h-3.5 text-indigo-400" />
          <span>Async Processing Active</span>
        </div>
      </div>

      {/* Active Job Processing Indicator */}
      {activeJobId && (
        <div className="p-4 rounded-xl bg-indigo-950/40 border border-indigo-800 text-indigo-200 animate-pulse flex items-center justify-between">
          <div className="flex items-center gap-3">
            <RefreshCw className="w-5 h-5 animate-spin text-indigo-400" />
            <div>
              <div className="text-xs font-bold text-white uppercase tracking-wider">
                Processing Job {activeJobId}
              </div>
              <div className="text-xs text-slate-400">
                Running Ingestion → Extraction → Rule Validation → Hybrid Search Indexing
              </div>
            </div>
          </div>
          <div className="text-right">
            <span className="text-sm font-mono font-bold text-indigo-300">{(jobProgress * 100).toFixed(0)}%</span>
            <span className="block text-[10px] text-slate-400 uppercase">{jobStatus}</span>
          </div>
        </div>
      )}

      {/* VIEW 1: UPLOAD */}
      {currentView === "upload" && (
        <div className="max-w-2xl mx-auto space-y-6 pt-4">
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-slate-800 hover:border-indigo-500/60 bg-slate-900/40 hover:bg-slate-900/70 p-12 rounded-3xl text-center cursor-pointer transition-all flex flex-col items-center justify-center min-h-[300px]"
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={(e) => e.target.files?.[0] && setSelectedFile(e.target.files[0])}
              className="hidden"
              accept=".pdf,.jpg,.jpeg,.png,.tiff,.tif,.xlsx,.xls,.csv"
            />
            <div className="w-16 h-16 rounded-2xl bg-indigo-600/10 text-indigo-400 border border-indigo-500/20 flex items-center justify-center mb-4">
              <Upload className="w-8 h-8" />
            </div>
            <h3 className="text-base font-semibold text-white">
              {selectedFile ? selectedFile.name : "Select or Drop Document to Ingest"}
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm">
              Accepts PDF invoices, receipts (JPG/PNG/TIFF), multi-sheet spreadsheets (XLSX, XLS), and CSVs.
            </p>
            {selectedFile && (
              <span className="mt-4 px-3 py-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full text-xs font-mono">
                {(selectedFile.size / 1024).toFixed(1)} KB ready
              </span>
            )}
          </div>

          <button
            onClick={handleUploadSubmit}
            disabled={!selectedFile || isUploading}
            className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-semibold text-sm rounded-2xl shadow-lg shadow-indigo-600/20 flex items-center justify-center gap-2 transition-all"
          >
            {isUploading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Submitting to Ingestion Queue...
              </>
            ) : (
              <>
                <FileText className="w-4 h-4" />
                Upload & Process Asynchronously
              </>
            )}
          </button>
        </div>
      )}

      {/* VIEW 2: DOCUMENTS LIST & QUEUE */}
      {currentView === "documents" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-200">Ingested Documents & Processing Queue</h3>
            <button
              onClick={fetchDocuments}
              className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh List
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-xl">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-900 border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-5 py-3.5">Filename</th>
                  <th className="px-5 py-3.5">Type</th>
                  <th className="px-5 py-3.5">Pages</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Ingested At</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="px-5 py-3.5 font-medium text-white flex items-center gap-2">
                      <FileText className="w-4 h-4 text-indigo-400" />
                      {doc.filename}
                    </td>
                    <td className="px-5 py-3.5 font-mono uppercase text-slate-400">{doc.file_type}</td>
                    <td className="px-5 py-3.5 font-mono">{doc.total_pages}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider ${
                          doc.status === "COMPLETED"
                            ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                            : doc.status === "REVIEW_REQUIRED"
                            ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                            : doc.status === "PROCESSING"
                            ? "bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 animate-pulse"
                            : "bg-red-500/10 text-red-400 border border-red-500/20"
                        }`}
                      >
                        {doc.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-slate-500 font-mono text-[11px]">
                      {new Date(doc.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => loadDocumentDetail(doc.id)}
                        className="px-3 py-1 bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 border border-indigo-500/20 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                      >
                        Inspect <ArrowRight className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
                {documents.length === 0 && (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-slate-500">
                      No documents ingested yet. Upload an invoice or spreadsheet to begin.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 3: INSPECTOR & MANUAL CORRECTION */}
      {currentView === "inspector" && docDetail && (
        <div className="space-y-6">
          {saveSuccessMsg && (
            <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800 text-emerald-300 flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-400" />
              <span>{saveSuccessMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left: Extracted Structured Form & Correction */}
            <div className="lg:col-span-6 space-y-6 bg-slate-900/80 border border-slate-800 p-6 rounded-2xl shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <div>
                  <h3 className="text-sm font-bold text-white">Extracted Financial Fields</h3>
                  <p className="text-xs text-slate-400">Review and correct values with instant re-validation</p>
                </div>
                <button
                  onClick={handleSaveCorrection}
                  disabled={isSavingCorrection}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-indigo-600/20"
                >
                  <Save className="w-3.5 h-3.5" />
                  {isSavingCorrection ? "Saving..." : "Save & Re-validate"}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-slate-400 font-medium mb-1">Invoice Number</label>
                  <input
                    type="text"
                    value={editForm.invoice_number || ""}
                    onChange={(e) => setEditForm({ ...editForm, invoice_number: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-medium mb-1">Invoice Date</label>
                  <input
                    type="text"
                    value={editForm.invoice_date || ""}
                    onChange={(e) => setEditForm({ ...editForm, invoice_date: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-slate-400 font-medium mb-1">Supplier / Vendor Name</label>
                  <input
                    type="text"
                    value={editForm.supplier_name || ""}
                    onChange={(e) => setEditForm({ ...editForm, supplier_name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-medium mb-1">Currency</label>
                  <input
                    type="text"
                    value={editForm.currency || "USD"}
                    onChange={(e) => setEditForm({ ...editForm, currency: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-medium mb-1">Subtotal Amount</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editForm.subtotal ?? ""}
                    onChange={(e) => setEditForm({ ...editForm, subtotal: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-medium mb-1">Tax / VAT Amount</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editForm.tax_amount ?? ""}
                    onChange={(e) => setEditForm({ ...editForm, tax_amount: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-medium mb-1">Total Amount</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editForm.total_amount ?? ""}
                    onChange={(e) => setEditForm({ ...editForm, total_amount: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              {/* Line Items List */}
              {editForm.line_items && editForm.line_items.length > 0 && (
                <div className="pt-2">
                  <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                    Line Items ({editForm.line_items.length})
                  </h4>
                  <div className="rounded-xl border border-slate-800 overflow-hidden">
                    <table className="w-full text-left text-[11px] text-slate-300">
                      <thead className="bg-slate-950 border-b border-slate-800 text-slate-400">
                        <tr>
                          <th className="p-2">Description</th>
                          <th className="p-2 text-right">Qty</th>
                          <th className="p-2 text-right">Unit</th>
                          <th className="p-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 font-mono">
                        {editForm.line_items.map((item, i) => (
                          <tr key={i}>
                            <td className="p-2">{item.description}</td>
                            <td className="p-2 text-right">{item.quantity}</td>
                            <td className="p-2 text-right">${item.unit_price.toFixed(2)}</td>
                            <td className="p-2 text-right text-emerald-400">${item.total_price.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Right: Validation Rule Results & Raw Text Preview */}
            <div className="lg:col-span-6 space-y-6">
              {/* Validation Badges Card */}
              <div className="bg-slate-900/80 border border-slate-800 p-6 rounded-2xl shadow-xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-indigo-400" />
                    Validation Diagnostic Report
                  </h4>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                      docDetail.validation?.is_valid
                        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        : "bg-red-500/10 text-red-400 border border-red-500/20"
                    }`}
                  >
                    {docDetail.validation?.is_valid ? "VALIDATED PASS" : "REQUIRES REVIEW"}
                  </span>
                </div>

                <div className="space-y-2">
                  {docDetail.validation?.rules?.map((rule, idx) => (
                    <div
                      key={idx}
                      className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                        rule.passed
                          ? "bg-slate-950/60 border-slate-800/80 text-slate-300"
                          : rule.severity === "CRITICAL"
                          ? "bg-red-950/30 border-red-800/60 text-red-300"
                          : "bg-amber-950/30 border-amber-800/60 text-amber-300"
                      }`}
                    >
                      {rule.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-semibold text-slate-200">{rule.rule_name}</div>
                        <div className="text-[11px] opacity-90 mt-0.5">{rule.message}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Raw Parsed Text */}
              <div className="bg-slate-900/80 border border-slate-800 p-6 rounded-2xl shadow-xl space-y-2">
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Raw Extracted Text</h4>
                <pre className="p-3 bg-slate-950 rounded-xl border border-slate-800/80 text-[11px] font-mono text-slate-300 max-h-60 overflow-y-auto whitespace-pre-wrap">
                  {docDetail.raw_text || "(No printable text stored)"}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 4: HYBRID SEARCH */}
      {currentView === "search" && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl shadow-xl flex flex-col md:flex-row gap-4 items-center">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-500" />
              <input
                type="text"
                placeholder="Search by keyword, invoice #, supplier or natural language query..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-300"
            >
              <option value="">All Statuses</option>
              <option value="COMPLETED">Completed</option>
              <option value="REVIEW_REQUIRED">Review Required</option>
              <option value="FAILED">Failed</option>
            </select>
            <button
              onClick={handleSearch}
              disabled={isSearching}
              className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold flex items-center gap-2"
            >
              {isSearching ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Hybrid Search
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-xl">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-900 border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-5 py-3.5">Filename</th>
                  <th className="px-5 py-3.5">Invoice #</th>
                  <th className="px-5 py-3.5">Supplier</th>
                  <th className="px-5 py-3.5">Total Amount</th>
                  <th className="px-5 py-3.5">Search Score</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {searchResults.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-800/30">
                    <td className="px-5 py-3.5 font-medium text-white">{item.filename}</td>
                    <td className="px-5 py-3.5 font-mono">{item.invoice_number || "-"}</td>
                    <td className="px-5 py-3.5">{item.supplier_name || "-"}</td>
                    <td className="px-5 py-3.5 font-mono text-emerald-400">
                      {item.total_amount ? `$${item.total_amount.toFixed(2)}` : "-"}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-indigo-400">
                      {item.search_score ? (item.search_score * 100).toFixed(1) + "%" : "-"}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => loadDocumentDetail(item.id)}
                        className="px-3 py-1 bg-indigo-600/10 text-indigo-400 border border-indigo-500/20 rounded-lg text-xs font-semibold"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
                {searchResults.length === 0 && (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-slate-500">
                      Enter a query and run search to see hybrid keyword and vector results.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
