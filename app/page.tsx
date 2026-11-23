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
  SlidersHorizontal,
  X,
  Server,
  Zap,
  Sparkles,
  ChevronRight,
  History,
  FileCheck,
  Cpu,
  Download,
  FolderOpen,
  CheckCheck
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

interface AuditLog {
  id: string;
  document_id: string;
  action: string;
  field_name: string;
  old_value: string;
  new_value: string;
  performed_by: string;
  timestamp: string;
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
  extraction_method?: string;
}

interface DocumentDetail extends DocumentItem {
  raw_text?: string;
  extraction?: ExtractionData;
  validation?: ValidationData;
  audit_logs?: AuditLog[];
}

interface ToastMessage {
  id: string;
  type: "success" | "error" | "info" | "warning";
  title: string;
  message: string;
}

export default function VacaskyDocumentIntelligence() {
  const [isMounted, setIsMounted] = useState(false);
  const [currentView, setCurrentView] = useState<"upload" | "documents" | "inspector" | "search">("upload");
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [docDetail, setDocDetail] = useState<DocumentDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);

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

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Toast notifications
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = (type: "success" | "error" | "info" | "warning", title: string, message: string) => {
    const id = Math.random().toString(36).slice(2, 9);
    setToasts((prev) => [...prev, { id, type, title, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Check microservice health
  const checkBackendHealth = async () => {
    try {
      const res = await fetch("/api/health");
      setBackendOnline(res.ok);
    } catch {
      setBackendOnline(false);
    }
  };

  useEffect(() => {
    setIsMounted(true);
    checkBackendHealth();
    fetchDocuments();
    const interval = setInterval(checkBackendHealth, 15000);
    return () => clearInterval(interval);
  }, []);

  // Fetch document list
  const fetchDocuments = async () => {
    try {
      const res = await fetch("/api/documents");
      if (res.ok) {
        const data = await res.json();
        setDocuments(data.documents || []);
      }
    } catch (err) {
      console.error("Failed to load documents", err);
    }
  };

  // Poll background job status
  useEffect(() => {
    if (!activeJobId) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/jobs/${activeJobId}`);
        if (res.ok) {
          const job = await res.json();
          setJobStatus(job.status);
          setJobProgress(job.progress || 0.15);

          if (job.status === "COMPLETED") {
            clearInterval(interval);
            setActiveJobId(null);
            fetchDocuments();
            addToast("success", "Processing Complete", `Document successfully ingested, verified, and indexed.`);
            if (job.document_id) {
              setSelectedDocId(job.document_id);
              loadDocumentDetail(job.document_id);
              setCurrentView("inspector");
            }
          } else if (job.status === "FAILED") {
            clearInterval(interval);
            setActiveJobId(null);
            addToast("error", "Processing Failed", job.error_message || "Document processing failed.");
          }
        }
      } catch (err) {
        console.error("Job polling error", err);
      }
    }, 1200);

    return () => clearInterval(interval);
  }, [activeJobId]);

  // Load document detail for Inspector
  const loadDocumentDetail = async (id: string) => {
    setIsLoadingDetail(true);
    try {
      const res = await fetch(`/api/documents/${id}`);
      if (res.ok) {
        const data = await res.json();
        setDocDetail(data);
        if (data.extraction) {
          setEditForm(data.extraction);
        }
      } else {
        addToast("error", "Document Error", "Unable to load document details.");
      }
    } catch (err: any) {
      addToast("error", "Network Error", err.message);
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleSelectDoc = (id: string) => {
    setSelectedDocId(id);
    loadDocumentDetail(id);
    setCurrentView("inspector");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const handleUploadSubmit = async () => {
    if (!selectedFile) {
      addToast("warning", "Select Document", "Please choose a file to upload.");
      return;
    }

    setIsUploading(true);
    setJobProgress(0.15);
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
        addToast("info", "Intake Queued", `Job #${data.job_id} scheduled for extraction.`);
      } else {
        addToast("error", "Upload Rejected", data.error || "Unable to queue document.");
      }
    } catch (err: any) {
      addToast("error", "Service Offline", "Microservice on port 8000 is not reachable.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveCorrection = async () => {
    if (!selectedDocId) return;
    setIsSavingCorrection(true);
    try {
      const res = await fetch(`/api/documents/${selectedDocId}/correct`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...editForm,
          corrected_by: "auditor"
        }),
      });
      const data = await res.json();
      if (res.ok) {
        addToast("success", "Audit Updated", "Corrections saved and re-validated.");
        loadDocumentDetail(selectedDocId);
        fetchDocuments();
      } else {
        addToast("error", "Update Failed", data.error || "Could not save correction.");
      }
    } catch (err: any) {
      addToast("error", "Network Error", err.message);
    } finally {
      setIsSavingCorrection(false);
    }
  };

  const handleExecuteSearch = async () => {
    setIsSearching(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.set("q", searchQuery);
      if (statusFilter) params.set("status", statusFilter);

      const res = await fetch(`/api/search?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setSearchResults(data.results || []);
      }
    } catch (err: any) {
      addToast("error", "Search Error", err.message);
    } finally {
      setIsSearching(false);
    }
  };

  // Helper stats
  const totalCount = documents.length;
  const completedCount = documents.filter((d) => d.status === "COMPLETED").length;
  const reviewRequiredCount = documents.filter((d) => d.status === "REVIEW_REQUIRED").length;

  if (!isMounted) {
    return (
      <div suppressHydrationWarning className="flex items-center justify-center min-h-[50vh]">
        <div className="flex items-center space-x-3 text-slate-500 font-medium">
          <RefreshCw className="w-5 h-5 animate-spin text-blue-600" />
          <span>Loading DocIntelligence Workspace...</span>
        </div>
      </div>
    );
  }

  return (
    <div suppressHydrationWarning className="space-y-8 max-w-7xl mx-auto">
      {/* Toast Notification Container */}
      <div suppressHydrationWarning className="fixed top-24 right-6 z-50 flex flex-col space-y-3 max-w-sm w-full pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start space-x-3 p-4 rounded-2xl border shadow-xl bg-white backdrop-blur-md transition-all duration-300 ${
              t.type === "success"
                ? "border-emerald-200 text-emerald-950 shadow-emerald-500/10"
                : t.type === "error"
                ? "border-rose-200 text-rose-950 shadow-rose-500/10"
                : t.type === "warning"
                ? "border-amber-200 text-amber-950 shadow-amber-500/10"
                : "border-blue-200 text-blue-950 shadow-blue-500/10"
            }`}
          >
            <div className="flex-shrink-0 mt-0.5">
              {t.type === "success" && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
              {t.type === "error" && <AlertTriangle className="w-5 h-5 text-rose-600" />}
              {t.type === "warning" && <ShieldAlert className="w-5 h-5 text-amber-600" />}
              {t.type === "info" && <Sparkles className="w-5 h-5 text-blue-600" />}
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="text-xs font-bold uppercase tracking-wider">{t.title}</h4>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{t.message}</p>
            </div>
            <button
              onClick={() => removeToast(t.id)}
              className="text-slate-400 hover:text-slate-700 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Vacasky Hero Banner & Overview */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 p-8 sm:p-10 text-white shadow-xl shadow-blue-600/15">
        <div className="relative z-10 max-w-3xl space-y-3">
          <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-xs font-semibold tracking-wide border border-white/20">
            <Sparkles className="w-3.5 h-3.5 text-blue-200" />
            <span>Clean Modern Document Intelligence Architecture</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
            Automate Financial Extraction with Certainty & Speed
          </h1>
          <p className="text-sm sm:text-base text-blue-100/90 max-w-2xl font-normal leading-relaxed">
            Ingest invoices, receipts, and multi-sheet statements. Powered by tuned local <strong>Qwen 2.5 3B</strong>, mathematical integrity checks, and hybrid semantic search.
          </p>
        </div>

        {/* Decorative background ambient circles */}
        <div className="absolute -right-12 -bottom-12 w-80 h-80 rounded-full bg-white/10 blur-2xl pointer-events-none" />
        <div className="absolute right-48 -top-24 w-64 h-64 rounded-full bg-blue-400/20 blur-3xl pointer-events-none" />
      </div>

      {/* Vacasky Modern KPI Highlights */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
        <div className="vacasky-surface p-6 rounded-3xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Repository</span>
            <div className="p-2.5 rounded-2xl bg-blue-50 text-blue-600">
              <Layers className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold text-slate-900 tracking-tight">{totalCount}</span>
            <span className="text-xs text-slate-500 font-medium">files indexed</span>
          </div>
          <p className="text-xs text-slate-500">Persistent SQLite WAL storage</p>
        </div>

        <div className="vacasky-surface p-6 rounded-3xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Auto-Validated</span>
            <div className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold text-emerald-600 tracking-tight">{completedCount}</span>
            <span className="text-xs text-emerald-700 font-medium">100% Math Match</span>
          </div>
          <p className="text-xs text-slate-500">Subtotal + Tax == Total verified</p>
        </div>

        <div className="vacasky-surface p-6 rounded-3xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Review Required</span>
            <div className="p-2.5 rounded-2xl bg-amber-50 text-amber-600">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold text-amber-600 tracking-tight">{reviewRequiredCount}</span>
            <span className="text-xs text-amber-700 font-medium">Discrepancy</span>
          </div>
          <p className="text-xs text-slate-500">Held for human auditor review</p>
        </div>

        <div className="vacasky-surface p-6 rounded-3xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">AI LLM Engine</span>
            <div className="p-2.5 rounded-2xl bg-purple-50 text-purple-600">
              <Cpu className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline space-x-1.5">
            <span className="text-lg font-bold text-purple-900 tracking-tight">Qwen 2.5 3B</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-purple-100 text-purple-700 font-bold">TUNED</span>
          </div>
          <div className="flex items-center space-x-2">
            <span className={`w-2 h-2 rounded-full ${backendOnline ? "bg-emerald-500" : "bg-rose-500"}`} />
            <span className="text-xs text-slate-600 font-medium">
              {backendOnline ? "Microservice Live (Port 8000)" : "Microservice Disconnected"}
            </span>
          </div>
        </div>
      </div>

      {/* Vacasky Segmented Floating Navigation Bar */}
      <div className="flex items-center justify-between flex-wrap gap-4 p-2 bg-white rounded-full border border-slate-200/80 shadow-sm">
        <div className="flex items-center space-x-1 sm:space-x-2">
          <button
            onClick={() => setCurrentView("upload")}
            className={`flex items-center space-x-2 px-5 py-2.5 rounded-full text-xs font-bold transition-all ${
              currentView === "upload"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/25"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/70"
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>Upload & Intake</span>
          </button>

          <button
            onClick={() => setCurrentView("documents")}
            className={`flex items-center space-x-2 px-5 py-2.5 rounded-full text-xs font-bold transition-all ${
              currentView === "documents"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/25"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/70"
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Documents ({documents.length})</span>
          </button>

          <button
            onClick={() => setCurrentView("inspector")}
            className={`flex items-center space-x-2 px-5 py-2.5 rounded-full text-xs font-bold transition-all ${
              currentView === "inspector"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/25"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/70"
            }`}
          >
            <Eye className="w-4 h-4" />
            <span>Review Inspector</span>
            {selectedDocId && (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse ml-0.5" />
            )}
          </button>

          <button
            onClick={() => setCurrentView("search")}
            className={`flex items-center space-x-2 px-5 py-2.5 rounded-full text-xs font-bold transition-all ${
              currentView === "search"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/25"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/70"
            }`}
          >
            <Search className="w-4 h-4" />
            <span>Hybrid Search</span>
          </button>
        </div>

        <button
          onClick={fetchDocuments}
          className="flex items-center space-x-1.5 px-4 py-2 rounded-full text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-all mr-2"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* VIEW 1: UPLOAD & INTAKE (Vacasky Clean Modern Card) */}
      {currentView === "upload" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <div className="vacasky-surface p-8 sm:p-10 rounded-3xl space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center space-x-2.5">
                  <Upload className="w-5 h-5 text-blue-600" />
                  <span>Document Intake & Processing Queue</span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-relaxed">
                  Drop multi-format business documents for automated optical parsing, Ollama Qwen 2.5 3B entity extraction, and mathematical verification.
                </p>
              </div>

              {/* Vacasky Clean Drag & Drop Area */}
              <div
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-3xl p-10 flex flex-col items-center justify-center cursor-pointer transition-all duration-300 ${
                  selectedFile
                    ? "border-blue-500 bg-blue-50/50"
                    : "border-slate-200 hover:border-blue-500/80 hover:bg-slate-50/80"
                }`}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif,.xlsx,.xls,.csv"
                  className="hidden"
                />

                <div className="w-16 h-16 rounded-3xl bg-blue-50 border border-blue-200/60 flex items-center justify-center text-blue-600 shadow-sm mb-4">
                  <Upload className="w-8 h-8" />
                </div>

                {selectedFile ? (
                  <div className="text-center">
                    <p className="text-base font-bold text-slate-900">{selectedFile.name}</p>
                    <p className="text-xs text-blue-600 font-semibold mt-1">
                      {(selectedFile.size / 1024).toFixed(1)} KB — Ready to Process
                    </p>
                  </div>
                ) : (
                  <div className="text-center space-y-1.5">
                    <p className="text-base font-bold text-slate-800">
                      Click to browse or drop your document here
                    </p>
                    <p className="text-xs text-slate-400">
                      Supports PDF (digital & scanned), PNG, JPG, TIFF, Excel (.xlsx/.xls), and CSV
                    </p>
                  </div>
                )}
              </div>

              {/* Supported format badges & submit */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
                <div className="flex items-center space-x-2">
                  <span className="text-xs text-slate-400 font-medium">Formats:</span>
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700">PDF</span>
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700">XLSX</span>
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700">CSV</span>
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700">OCR Image</span>
                </div>

                <button
                  onClick={handleUploadSubmit}
                  disabled={!selectedFile || isUploading}
                  className="w-full sm:w-auto flex items-center justify-center space-x-2 px-8 py-3.5 rounded-full font-bold text-xs text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-blue-600/25 transition-all"
                >
                  {isUploading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Ingesting Document...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-4 h-4" />
                      <span>Start Extraction Pipeline</span>
                    </>
                  )}
                </button>
              </div>

              {/* Active Progress Card */}
              {activeJobId && (
                <div className="p-5 rounded-2xl bg-blue-50/70 border border-blue-200/60 space-y-3">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-blue-900 flex items-center space-x-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600" />
                      <span>Pipeline Status: {jobStatus || "PROCESSING"}</span>
                    </span>
                    <span className="text-blue-700 font-mono">{(jobProgress * 100).toFixed(0)}%</span>
                  </div>

                  <div className="w-full h-2.5 rounded-full bg-blue-200/60 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-blue-600 to-indigo-600 transition-all duration-300"
                      style={{ width: `${Math.max(15, jobProgress * 100)}%` }}
                    />
                  </div>

                  <div className="flex justify-between text-[11px] text-blue-700/80 font-medium">
                    <span>1. Integrity & Magic-Bytes</span>
                    <span>2. Text & OCR</span>
                    <span>3. Qwen Extraction</span>
                    <span>4. Math Verification</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: AI Extraction Highlights */}
          <div className="space-y-6">
            <div className="vacasky-surface p-6 sm:p-8 rounded-3xl space-y-4">
              <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-blue-600" />
                <span>Zero-Hallucination Guardrails</span>
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed font-normal">
                Every document is parsed using <strong>qwen2.5-invoice:3b</strong> with greedy decoding (temperature 0.0000), calibrated schema enforcement, and arithmetic cross-verification.
              </p>

              <div className="pt-2 border-t border-slate-100 space-y-3.5">
                <div className="flex items-start space-x-3 text-xs">
                  <div className="p-1 rounded-full bg-blue-50 text-blue-600 mt-0.5">
                    <CheckCheck className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-900">Schema Constraints:</span>
                    <p className="text-slate-500 text-[11px]">Uncertain or absent fields emit explicit null.</p>
                  </div>
                </div>

                <div className="flex items-start space-x-3 text-xs">
                  <div className="p-1 rounded-full bg-blue-50 text-blue-600 mt-0.5">
                    <CheckCheck className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-900">Mathematical Verification:</span>
                    <p className="text-slate-500 text-[11px]">Verifies subtotal + tax == total and item sums.</p>
                  </div>
                </div>

                <div className="flex items-start space-x-3 text-xs">
                  <div className="p-1 rounded-full bg-blue-50 text-blue-600 mt-0.5">
                    <CheckCheck className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-900">Audit Trail History:</span>
                    <p className="text-slate-500 text-[11px]">Every human override is logged with user and timestamp.</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Ingested List */}
            <div className="vacasky-surface p-6 rounded-3xl space-y-3">
              <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Recently Ingested</h4>
              <div className="divide-y divide-slate-100">
                {documents.slice(0, 4).map((doc) => (
                  <div
                    key={doc.id}
                    onClick={() => handleSelectDoc(doc.id)}
                    className="py-3 flex items-center justify-between cursor-pointer hover:text-blue-600 transition-colors group"
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-slate-400 group-hover:text-blue-600 flex-shrink-0" />
                      <span className="text-xs font-medium text-slate-700 truncate group-hover:text-blue-600">{doc.filename}</span>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                        doc.status === "COMPLETED"
                          ? "bg-emerald-50 text-emerald-700"
                          : doc.status === "REVIEW_REQUIRED"
                          ? "bg-amber-50 text-amber-800"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {doc.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: DOCUMENTS REPOSITORY (Vacasky Card Table) */}
      {currentView === "documents" && (
        <div className="vacasky-surface p-8 rounded-3xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">Indexed Documents Repository</h2>
              <p className="text-xs text-slate-500 mt-1">Review all financial documents stored in SQLite WAL database with extraction state.</p>
            </div>
            <div className="flex items-center space-x-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-slate-50 text-xs text-slate-700 font-semibold border border-slate-200 rounded-full px-4 py-2 outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All Statuses</option>
                <option value="COMPLETED">Completed (Valid)</option>
                <option value="REVIEW_REQUIRED">Review Required</option>
                <option value="FAILED">Failed</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 uppercase font-semibold">
                <tr>
                  <th className="py-3.5 px-4">Document</th>
                  <th className="py-3.5 px-4">Type</th>
                  <th className="py-3.5 px-4">Size</th>
                  <th className="py-3.5 px-4">Pages / Sheets</th>
                  <th className="py-3.5 px-4">Validation Status</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {documents
                  .filter((d) => !statusFilter || d.status === statusFilter)
                  .map((doc) => (
                    <tr
                      key={doc.id}
                      className="hover:bg-blue-50/40 transition-colors cursor-pointer"
                      onClick={() => handleSelectDoc(doc.id)}
                    >
                      <td className="py-4 px-4 font-bold text-slate-900 flex items-center space-x-2.5">
                        <FileText className="w-4 h-4 text-blue-600 flex-shrink-0" />
                        <span className="truncate max-w-xs">{doc.filename}</span>
                      </td>
                      <td className="py-4 px-4 font-mono text-slate-500 font-semibold">{doc.file_type}</td>
                      <td className="py-4 px-4 text-slate-600">{(doc.file_size / 1024).toFixed(1)} KB</td>
                      <td className="py-4 px-4 text-slate-600 font-medium">{doc.total_pages}</td>
                      <td className="py-4 px-4">
                        <span
                          className={`inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold ${
                            doc.status === "COMPLETED"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : doc.status === "REVIEW_REQUIRED"
                              ? "bg-amber-50 text-amber-800 border border-amber-200"
                              : "bg-rose-50 text-rose-700 border border-rose-200"
                          }`}
                        >
                          {doc.status}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-slate-500">
                        {new Date(doc.created_at).toLocaleTimeString()}
                      </td>
                      <td className="py-4 px-4 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectDoc(doc.id);
                          }}
                          className="inline-flex items-center space-x-1 text-blue-600 hover:text-blue-700 font-bold"
                        >
                          <span>Inspect</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 3: SIDE-BY-SIDE REVIEW INSPECTOR */}
      {currentView === "inspector" && (
        <div className="space-y-6">
          {!selectedDocId ? (
            <div className="vacasky-surface p-16 rounded-3xl text-center space-y-4">
              <div className="w-16 h-16 rounded-3xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto shadow-sm">
                <FileText className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">No Document Selected for Inspection</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Select a document from the repository or upload a new file to inspect its raw text, extracted fields, and validation rules.
              </p>
              <button
                onClick={() => setCurrentView("documents")}
                className="px-6 py-2.5 rounded-full text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 transition-all shadow-md shadow-blue-600/20"
              >
                Browse Repository
              </button>
            </div>
          ) : isLoadingDetail ? (
            <div className="vacasky-surface p-20 rounded-3xl text-center space-y-3">
              <RefreshCw className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
              <p className="text-sm font-semibold text-slate-700">Loading document metadata and extracted records...</p>
            </div>
          ) : docDetail ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Raw Text & OCR (4 cols) */}
              <div className="lg:col-span-4 vacasky-surface p-6 rounded-3xl space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
                    <FileText className="w-4 h-4 text-blue-600" />
                    <span>Raw Document Text</span>
                  </h3>
                  <span className="text-xs text-slate-400 font-mono font-medium">
                    {docDetail.raw_text?.length || 0} chars
                  </span>
                </div>

                <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 font-mono text-[11px] text-slate-700 h-[640px] overflow-y-auto whitespace-pre-wrap leading-relaxed select-text">
                  {docDetail.raw_text || "[No raw text extracted]"}
                </div>
              </div>

              {/* Middle Column: Extracted Entities Form (5 cols) */}
              <div className="lg:col-span-5 vacasky-surface p-6 rounded-3xl space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
                      <Edit3 className="w-4 h-4 text-blue-600" />
                      <span>Extracted Financial Entities</span>
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Verify or edit values. All changes write to the audit trail.
                    </p>
                  </div>
                  <button
                    onClick={handleSaveCorrection}
                    disabled={isSavingCorrection}
                    className="flex items-center space-x-1.5 px-5 py-2.5 rounded-full text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition-all shadow-md shadow-blue-600/20"
                  >
                    {isSavingCorrection ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>Save & Re-Validate</span>
                  </button>
                </div>

                {/* Form fields */}
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="text-slate-500 text-[11px] font-semibold">Invoice Number</label>
                    <input
                      type="text"
                      value={editForm.invoice_number || ""}
                      onChange={(e) => setEditForm({ ...editForm, invoice_number: e.target.value })}
                      className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-mono font-semibold focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 text-[11px] font-semibold">Invoice Date</label>
                    <input
                      type="text"
                      value={editForm.invoice_date || ""}
                      onChange={(e) => setEditForm({ ...editForm, invoice_date: e.target.value })}
                      className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-mono font-semibold focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="text-slate-500 text-[11px] font-semibold">Supplier / Vendor Name</label>
                    <input
                      type="text"
                      value={editForm.supplier_name || ""}
                      onChange={(e) => setEditForm({ ...editForm, supplier_name: e.target.value })}
                      className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-semibold focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 text-[11px] font-semibold">Subtotal Amount</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editForm.subtotal ?? ""}
                      onChange={(e) => setEditForm({ ...editForm, subtotal: parseFloat(e.target.value) || 0 })}
                      className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-mono font-semibold focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 text-[11px] font-semibold">Tax Amount</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editForm.tax_amount ?? ""}
                      onChange={(e) => setEditForm({ ...editForm, tax_amount: parseFloat(e.target.value) || 0 })}
                      className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-mono font-semibold focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="text-slate-500 text-[11px] font-semibold">Total Payable Amount</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editForm.total_amount ?? ""}
                      onChange={(e) => setEditForm({ ...editForm, total_amount: parseFloat(e.target.value) || 0 })}
                      className="mt-1 w-full bg-blue-50/60 border border-blue-200 rounded-xl px-3 py-2 text-blue-900 font-mono font-bold text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>
                </div>

                {/* Line Items Table */}
                <div className="pt-2">
                  <h4 className="text-xs font-bold text-slate-800 flex items-center justify-between mb-2">
                    <span className="flex items-center space-x-1.5">
                      <TableIcon className="w-4 h-4 text-blue-600" />
                      <span>Line Items ({editForm.line_items?.length || 0})</span>
                    </span>
                  </h4>

                  <div className="max-h-56 overflow-y-auto rounded-2xl border border-slate-200 bg-white">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Description</th>
                          <th className="py-2.5 px-2 text-right">Qty</th>
                          <th className="py-2.5 px-2 text-right">Unit $</th>
                          <th className="py-2.5 px-3 text-right">Total $</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {editForm.line_items && editForm.line_items.length > 0 ? (
                          editForm.line_items.map((item, idx) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="py-2.5 px-3 text-slate-800 font-medium">{item.description}</td>
                              <td className="py-2.5 px-2 text-right font-mono text-slate-600">{item.quantity}</td>
                              <td className="py-2.5 px-2 text-right font-mono text-slate-600">${item.unit_price.toFixed(2)}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600">${item.total_price.toFixed(2)}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={4} className="py-4 text-center text-slate-400">
                              No tabular line items parsed for this document.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Right Column: Validation Gate & Audit Trail (3 cols) */}
              <div className="lg:col-span-3 space-y-6">
                {/* Validation Status Card */}
                <div className="vacasky-surface p-6 rounded-3xl space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
                      <ShieldAlert className="w-4 h-4 text-blue-600" />
                      <span>Validation Gate</span>
                    </h3>
                    <span
                      className={`text-xs px-3 py-1 rounded-full font-bold ${
                        docDetail.validation?.is_valid
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-rose-50 text-rose-700 border border-rose-200"
                      }`}
                    >
                      {docDetail.validation?.is_valid ? "VALID" : "FLAGGED"}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {docDetail.validation?.rules?.map((rule, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-2xl border text-xs space-y-1 ${
                          rule.passed
                            ? "bg-emerald-50/60 border-emerald-200 text-emerald-950"
                            : "bg-rose-50/60 border-rose-200 text-rose-950"
                        }`}
                      >
                        <div className="flex items-center justify-between font-bold">
                          <span>{rule.rule_name}</span>
                          <span>{rule.passed ? "PASS" : "FAIL"}</span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-snug">{rule.message}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Audit Trail Card */}
                <div className="vacasky-surface p-6 rounded-3xl space-y-3">
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center space-x-2">
                    <History className="w-3.5 h-3.5 text-blue-600" />
                    <span>Audit Trail Log</span>
                  </h4>

                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 text-[11px]">
                    {docDetail.audit_logs && docDetail.audit_logs.length > 0 ? (
                      docDetail.audit_logs.map((log) => (
                        <div key={log.id} className="py-2.5 space-y-1">
                          <div className="flex items-center justify-between text-slate-500">
                            <span className="font-mono font-bold text-blue-600">{log.field_name}</span>
                            <span>{new Date(log.timestamp).toLocaleTimeString()}</span>
                          </div>
                          <div className="text-slate-800">
                            <span className="line-through text-rose-500 mr-2">{log.old_value || "null"}</span>
                            <span className="text-emerald-600 font-bold">{log.new_value}</span>
                          </div>
                          <div className="text-[10px] text-slate-400">By: {log.performed_by}</div>
                        </div>
                      ))
                    ) : (
                      <p className="py-3 text-slate-400 text-center">No manual edits recorded yet.</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* VIEW 4: HYBRID SEARCH (Vacasky Clean Search Bar) */}
      {currentView === "search" && (
        <div className="vacasky-surface p-8 sm:p-10 rounded-3xl space-y-6">
          <div className="max-w-2xl">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center space-x-2.5">
              <Search className="w-5 h-5 text-blue-600" />
              <span>Hybrid Semantic & Keyword Search</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Search across structured entity extractions and full raw text using SQL filtering combined with vector semantic similarity.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 absolute left-4 top-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search vendor, invoice #, line items, or natural query ('find hosting server bills')..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleExecuteSearch()}
                className="w-full bg-slate-50 border border-slate-200 rounded-full pl-11 pr-4 py-3.5 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:ring-2 focus:ring-blue-500 outline-none font-medium"
              />
            </div>

            <button
              onClick={handleExecuteSearch}
              disabled={isSearching}
              className="w-full sm:w-auto flex items-center justify-center space-x-2 px-8 py-3.5 rounded-full text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition-all shadow-md shadow-blue-600/20"
            >
              {isSearching ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>Search Repository</span>
            </button>
          </div>

          {/* Results list */}
          <div className="pt-4 space-y-3">
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              Search Results ({searchResults.length})
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {searchResults.map((res) => (
                <div
                  key={res.id}
                  onClick={() => handleSelectDoc(res.id)}
                  className="vacasky-card p-6 rounded-3xl cursor-pointer space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 truncate max-w-xs">{res.filename}</span>
                    <span className="px-3 py-1 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200/60 font-mono">
                      Match: {(res.search_score * 100).toFixed(1)}%
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs text-slate-600">
                    <div>
                      <span className="text-[10px] text-slate-400 font-semibold block uppercase">Vendor</span>
                      <span className="text-slate-900 font-bold truncate block">{res.supplier_name || "—"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 font-semibold block uppercase">Invoice #</span>
                      <span className="text-slate-900 font-mono font-bold block">{res.invoice_number || "—"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 font-semibold block uppercase">Date</span>
                      <span className="text-slate-700 block">{res.invoice_date || "—"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 font-semibold block uppercase">Total</span>
                      <span className="text-emerald-600 font-extrabold text-sm block">
                        {res.total_amount ? `$${res.total_amount.toFixed(2)}` : "—"}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
