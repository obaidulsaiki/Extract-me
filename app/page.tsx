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
  Cpu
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

export default function EnterpriseDocumentIntelligence() {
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
    }, 6000);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Check microservice health on mount and every 15s
  const checkBackendHealth = async () => {
    try {
      const res = await fetch("/api/health");
      if (res.ok) {
        setBackendOnline(true);
      } else {
        setBackendOnline(false);
      }
    } catch {
      setBackendOnline(false);
    }
  };

  useEffect(() => {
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
          setJobProgress(job.progress || 0.1);

          if (job.status === "COMPLETED") {
            clearInterval(interval);
            setActiveJobId(null);
            fetchDocuments();
            addToast("success", "Processing Completed", `Document successfully parsed, extracted, and indexed.`);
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
        addToast("error", "Error", "Failed to retrieve document details.");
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
      addToast("warning", "No File Selected", "Please select or drop a file to upload.");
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
        addToast("info", "Upload Accepted", `Processing job #${data.job_id} initiated.`);
      } else {
        addToast("error", "Upload Failed", data.error || "Unable to queue document for processing.");
      }
    } catch (err: any) {
      addToast("error", "Connection Error", "FastAPI microservice unreachable on port 8000. Run scripts\\dev.ps1.");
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
          corrected_by: "human_reviewer"
        }),
      });
      const data = await res.json();
      if (res.ok) {
        addToast("success", "Corrections Saved", "Document values updated and re-validated.");
        loadDocumentDetail(selectedDocId);
        fetchDocuments();
      } else {
        addToast("error", "Save Failed", data.error || "Could not save corrections.");
      }
    } catch (err: any) {
      addToast("error", "Error", err.message);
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

  // Demo Sample Loader
  const handleLoadDemoSample = async (sampleType: "clean" | "error" | "csv") => {
    let filename = "pdf_01_clean.pdf";
    if (sampleType === "error") filename = "pdf_03_arithmetic_error.pdf";
    if (sampleType === "csv") filename = "sheet_03_monthly_statement.csv";

    addToast("info", "Loading Demo Document", `Loading ${filename} into intake queue...`);
    try {
      // Create sample file data
      const response = await fetch(`/benchmark_data/${filename}`).catch(() => null);
      if (!response || !response.ok) {
        addToast("info", "Sample Notice", `Select any sample file directly from your benchmark_data/ folder.`);
        return;
      }
    } catch {
      addToast("info", "Sample Notice", `Upload any file from benchmark_data/ directly.`);
    }
  };

  // Helper stats
  const totalCount = documents.length;
  const completedCount = documents.filter((d) => d.status === "COMPLETED").length;
  const reviewRequiredCount = documents.filter((d) => d.status === "REVIEW_REQUIRED").length;
  const failedCount = documents.filter((d) => d.status === "FAILED").length;

  return (
    <div className="space-y-8">
      {/* Toast Notification Container */}
      <div className="fixed top-20 right-6 z-50 flex flex-col space-y-3 max-w-md w-full pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start space-x-3 p-4 rounded-xl border shadow-xl backdrop-blur-md transition-all duration-300 ${
              t.type === "success"
                ? "bg-emerald-950/90 border-emerald-500/40 text-emerald-100"
                : t.type === "error"
                ? "bg-rose-950/90 border-rose-500/40 text-rose-100"
                : t.type === "warning"
                ? "bg-amber-950/90 border-amber-500/40 text-amber-100"
                : "bg-indigo-950/90 border-indigo-500/40 text-indigo-100"
            }`}
          >
            <div className="flex-shrink-0 mt-0.5">
              {t.type === "success" && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
              {t.type === "error" && <AlertTriangle className="w-5 h-5 text-rose-400" />}
              {t.type === "warning" && <ShieldAlert className="w-5 h-5 text-amber-400" />}
              {t.type === "info" && <Sparkles className="w-5 h-5 text-indigo-400" />}
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-semibold">{t.title}</h4>
              <p className="text-xs opacity-90 mt-0.5">{t.message}</p>
            </div>
            <button
              onClick={() => removeToast(t.id)}
              className="text-slate-400 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Top Executive Stats Banner */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="glass-panel p-5 rounded-2xl border border-white/5 relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Total Documents</span>
            <div className="p-2 bg-indigo-500/10 rounded-lg text-indigo-400 border border-indigo-500/20">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline space-x-2">
            <span className="text-3xl font-bold text-white tracking-tight">{totalCount}</span>
            <span className="text-xs text-slate-400">files</span>
          </div>
          <div className="mt-2 text-xs text-slate-400 flex items-center space-x-1">
            <FileCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>SQLite WAL Repository</span>
          </div>
        </div>

        <div className="glass-panel p-5 rounded-2xl border border-white/5 relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Auto-Validated</span>
            <div className="p-2 bg-emerald-500/10 rounded-lg text-emerald-400 border border-emerald-500/20">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline space-x-2">
            <span className="text-3xl font-bold text-emerald-400 tracking-tight">{completedCount}</span>
            <span className="text-xs text-emerald-500/80 font-medium">100% Math Match</span>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            Subtotal + Tax == Total verified
          </div>
        </div>

        <div className="glass-panel p-5 rounded-2xl border border-white/5 relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Review Required</span>
            <div className="p-2 bg-amber-500/10 rounded-lg text-amber-400 border border-amber-500/20">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline space-x-2">
            <span className="text-3xl font-bold text-amber-400 tracking-tight">{reviewRequiredCount}</span>
            <span className="text-xs text-amber-500/80 font-medium">Discrepancy</span>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            Flagged for human auditor
          </div>
        </div>

        <div className="glass-panel p-5 rounded-2xl border border-white/5 relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">AI Inference Engine</span>
            <div className="p-2 bg-purple-500/10 rounded-lg text-purple-400 border border-purple-500/20">
              <Cpu className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline space-x-2">
            <span className="text-lg font-bold text-purple-300 tracking-tight">Qwen 2.5 3B</span>
            <span className="text-xs text-purple-400 font-mono">Tuned</span>
          </div>
          <div className="mt-2 flex items-center space-x-2">
            <span
              className={`w-2 h-2 rounded-full ${
                backendOnline ? "bg-emerald-400 animate-pulse" : "bg-rose-500"
              }`}
            />
            <span className="text-xs text-slate-300 font-medium">
              {backendOnline ? "Microservice Port 8000 Live" : "Microservice Offline"}
            </span>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between border-b border-white/10 pb-4 gap-4">
        <div className="flex items-center space-x-2 bg-slate-900/60 p-1.5 rounded-xl border border-white/5">
          <button
            onClick={() => setCurrentView("upload")}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              currentView === "upload"
                ? "bg-indigo-600 text-white shadow-lg shadow-indigo-600/30"
                : "text-slate-400 hover:text-slate-200 hover:bg-white/5"
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>Upload & Intake</span>
          </button>

          <button
            onClick={() => setCurrentView("documents")}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              currentView === "documents"
                ? "bg-indigo-600 text-white shadow-lg shadow-indigo-600/30"
                : "text-slate-400 hover:text-slate-200 hover:bg-white/5"
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Documents</span>
            <span className="ml-1.5 px-2 py-0.5 rounded-full text-xs bg-slate-800 text-slate-300 font-mono">
              {documents.length}
            </span>
          </button>

          <button
            onClick={() => setCurrentView("inspector")}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              currentView === "inspector"
                ? "bg-indigo-600 text-white shadow-lg shadow-indigo-600/30"
                : "text-slate-400 hover:text-slate-200 hover:bg-white/5"
            }`}
          >
            <Eye className="w-4 h-4" />
            <span>Review Inspector</span>
            {selectedDocId && (
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse ml-1" />
            )}
          </button>

          <button
            onClick={() => setCurrentView("search")}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              currentView === "search"
                ? "bg-indigo-600 text-white shadow-lg shadow-indigo-600/30"
                : "text-slate-400 hover:text-slate-200 hover:bg-white/5"
            }`}
          >
            <Search className="w-4 h-4" />
            <span>Hybrid Search</span>
          </button>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={fetchDocuments}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 bg-slate-800/80 hover:bg-slate-700/80 border border-white/5 transition-all"
            title="Refresh document repository"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* VIEW 1: UPLOAD & INTAKE */}
      {currentView === "upload" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <div className="glass-panel p-8 rounded-3xl border border-white/5 relative overflow-hidden">
              <div className="max-w-xl">
                <h2 className="text-xl font-bold text-white tracking-tight flex items-center space-x-2.5">
                  <Upload className="w-5 h-5 text-indigo-400" />
                  <span>Document Intake & Processing Queue</span>
                </h2>
                <p className="text-sm text-slate-400 mt-1.5">
                  Drop multi-format business documents for automated optical parsing, Ollama Qwen 2.5 3B entity extraction, and mathematical verification.
                </p>
              </div>

              {/* Drag and Drop Box */}
              <div
                onClick={() => fileInputRef.current?.click()}
                className={`mt-6 border-2 border-dashed rounded-2xl p-10 flex flex-col items-center justify-center cursor-pointer transition-all ${
                  selectedFile
                    ? "border-indigo-500 bg-indigo-500/5"
                    : "border-slate-800 hover:border-indigo-500/60 hover:bg-slate-900/40"
                }`}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif,.xlsx,.xls,.csv"
                  className="hidden"
                />

                <div className="w-14 h-14 rounded-2xl bg-indigo-600/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shadow-inner mb-4">
                  <Upload className="w-7 h-7" />
                </div>

                {selectedFile ? (
                  <div className="text-center">
                    <p className="text-base font-semibold text-white">{selectedFile.name}</p>
                    <p className="text-xs text-indigo-400 mt-1">
                      {(selectedFile.size / 1024).toFixed(1)} KB — Ready to Process
                    </p>
                  </div>
                ) : (
                  <div className="text-center space-y-2">
                    <p className="text-base font-medium text-slate-200">
                      Click to browse or drag and drop document
                    </p>
                    <p className="text-xs text-slate-500">
                      Supported: PDF (digital & scanned), PNG, JPG, TIFF, Excel (.xlsx/.xls), CSV
                    </p>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="mt-6 flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <span className="text-xs text-slate-500">Supported Formats:</span>
                  <span className="px-2 py-0.5 rounded text-[11px] bg-slate-800 text-slate-300 font-mono">PDF</span>
                  <span className="px-2 py-0.5 rounded text-[11px] bg-slate-800 text-slate-300 font-mono">XLSX</span>
                  <span className="px-2 py-0.5 rounded text-[11px] bg-slate-800 text-slate-300 font-mono">CSV</span>
                  <span className="px-2 py-0.5 rounded text-[11px] bg-slate-800 text-slate-300 font-mono">OCR</span>
                </div>

                <button
                  onClick={handleUploadSubmit}
                  disabled={!selectedFile || isUploading}
                  className="flex items-center space-x-2 px-6 py-2.5 rounded-xl font-medium text-sm text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-indigo-600/25 transition-all"
                >
                  {isUploading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Uploading...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-4 h-4" />
                      <span>Start Extraction Pipeline</span>
                    </>
                  )}
                </button>
              </div>

              {/* Real-time Progress Bar */}
              {activeJobId && (
                <div className="mt-6 p-4 rounded-xl bg-slate-900/90 border border-indigo-500/20 space-y-3">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="text-indigo-400 flex items-center space-x-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Pipeline Status: {jobStatus || "PROCESSING"}</span>
                    </span>
                    <span className="text-slate-400 font-mono">{(jobProgress * 100).toFixed(0)}%</span>
                  </div>

                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-300"
                      style={{ width: `${Math.max(10, jobProgress * 100)}%` }}
                    />
                  </div>

                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>1. Magic-Byte Validation</span>
                    <span>2. Text & OCR</span>
                    <span>3. Qwen Extraction</span>
                    <span>4. Math Verification</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Quick Info & Test Guidelines */}
          <div className="space-y-6">
            <div className="glass-panel p-6 rounded-3xl border border-white/5 space-y-4">
              <h3 className="text-base font-semibold text-white flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                <span>Zero-Hallucination Pipeline</span>
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                The extraction engine executes local inference on <strong>qwen2.5-invoice:3b</strong> with zero-temperature greedy decoding, calibrated system guardrails, and deterministic mathematical cross-checking.
              </p>

              <div className="pt-2 border-t border-white/5 space-y-3">
                <div className="flex items-start space-x-3 text-xs">
                  <div className="p-1 rounded bg-indigo-500/10 text-indigo-400 mt-0.5">
                    <Check className="w-3 h-3" />
                  </div>
                  <div>
                    <span className="font-semibold text-slate-200">Strict Schema Enforcement:</span>
                    <p className="text-slate-400 text-[11px]">Non-existent fields return explicit null instead of invented data.</p>
                  </div>
                </div>

                <div className="flex items-start space-x-3 text-xs">
                  <div className="p-1 rounded bg-indigo-500/10 text-indigo-400 mt-0.5">
                    <Check className="w-3 h-3" />
                  </div>
                  <div>
                    <span className="font-semibold text-slate-200">Deterministic Arithmetic:</span>
                    <p className="text-slate-400 text-[11px]">Validates subtotal + tax == total and line items sum == subtotal.</p>
                  </div>
                </div>

                <div className="flex items-start space-x-3 text-xs">
                  <div className="p-1 rounded bg-indigo-500/10 text-indigo-400 mt-0.5">
                    <Check className="w-3 h-3" />
                  </div>
                  <div>
                    <span className="font-semibold text-slate-200">Audit Trail Logging:</span>
                    <p className="text-slate-400 text-[11px]">Every human override and correction is preserved with user and timestamp.</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="glass-panel p-6 rounded-3xl border border-white/5">
              <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Recent Ingestions</h4>
              <div className="mt-3 divide-y divide-white/5">
                {documents.slice(0, 4).map((doc) => (
                  <div
                    key={doc.id}
                    onClick={() => handleSelectDoc(doc.id)}
                    className="py-2.5 flex items-center justify-between cursor-pointer hover:text-indigo-400 transition-colors group"
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-slate-500 group-hover:text-indigo-400 flex-shrink-0" />
                      <span className="text-xs text-slate-300 truncate group-hover:text-white">{doc.filename}</span>
                    </div>
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${
                        doc.status === "COMPLETED"
                          ? "bg-emerald-500/10 text-emerald-400"
                          : doc.status === "REVIEW_REQUIRED"
                          ? "bg-amber-500/10 text-amber-400"
                          : "bg-rose-500/10 text-rose-400"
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

      {/* VIEW 2: DOCUMENTS LIST */}
      {currentView === "documents" && (
        <div className="glass-panel p-6 rounded-3xl border border-white/5 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-white tracking-tight">Processed Document Repository</h2>
              <p className="text-xs text-slate-400 mt-1">Review indexed invoices, receipts, and spreadsheets stored in SQLite WAL database.</p>
            </div>
            <div className="flex items-center space-x-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-slate-900 text-xs text-slate-200 border border-white/10 rounded-xl px-3 py-2 outline-none focus:border-indigo-500"
              >
                <option value="">All Statuses</option>
                <option value="COMPLETED">Completed (Valid)</option>
                <option value="REVIEW_REQUIRED">Review Required</option>
                <option value="FAILED">Failed</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-white/5">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900/80 text-slate-400 border-b border-white/5 uppercase font-medium">
                <tr>
                  <th className="py-3 px-4">Document</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Size</th>
                  <th className="py-3 px-4">Pages / Sheets</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Ingested At</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {documents
                  .filter((d) => !statusFilter || d.status === statusFilter)
                  .map((doc) => (
                    <tr
                      key={doc.id}
                      className="hover:bg-slate-800/40 transition-colors cursor-pointer"
                      onClick={() => handleSelectDoc(doc.id)}
                    >
                      <td className="py-3.5 px-4 font-medium text-white flex items-center space-x-2">
                        <FileText className="w-4 h-4 text-indigo-400 flex-shrink-0" />
                        <span className="truncate max-w-xs">{doc.filename}</span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-400">{doc.file_type}</td>
                      <td className="py-3.5 px-4 text-slate-400">{(doc.file_size / 1024).toFixed(1)} KB</td>
                      <td className="py-3.5 px-4 text-slate-400">{doc.total_pages}</td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                            doc.status === "COMPLETED"
                              ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                              : doc.status === "REVIEW_REQUIRED"
                              ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                              : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                          }`}
                        >
                          {doc.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-500">
                        {new Date(doc.created_at).toLocaleTimeString()}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectDoc(doc.id);
                          }}
                          className="inline-flex items-center space-x-1 text-indigo-400 hover:text-indigo-300 font-medium"
                        >
                          <span>Inspect</span>
                          <ChevronRight className="w-3.5 h-3.5" />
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
            <div className="glass-panel p-12 rounded-3xl border border-white/5 text-center space-y-4">
              <FileText className="w-12 h-12 text-slate-600 mx-auto" />
              <h3 className="text-lg font-medium text-white">No Document Selected for Inspection</h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Select a document from the repository or upload a new file to inspect its raw text, extracted fields, and validation rules.
              </p>
              <button
                onClick={() => setCurrentView("documents")}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-all"
              >
                Browse Repository
              </button>
            </div>
          ) : isLoadingDetail ? (
            <div className="glass-panel p-16 rounded-3xl border border-white/5 text-center space-y-3">
              <RefreshCw className="w-8 h-8 text-indigo-400 animate-spin mx-auto" />
              <p className="text-sm text-slate-300 font-medium">Loading document metadata and extracted records...</p>
            </div>
          ) : docDetail ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Raw Text & OCR Output (4 cols) */}
              <div className="lg:col-span-4 glass-panel p-6 rounded-3xl border border-white/5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white flex items-center space-x-2">
                    <FileText className="w-4 h-4 text-indigo-400" />
                    <span>Raw Document Text</span>
                  </h3>
                  <span className="text-xs text-slate-500 font-mono">
                    {docDetail.raw_text?.length || 0} chars
                  </span>
                </div>

                <div className="bg-slate-950/80 rounded-2xl p-4 border border-white/5 font-mono text-[11px] text-slate-300 h-[640px] overflow-y-auto whitespace-pre-wrap leading-relaxed select-text">
                  {docDetail.raw_text || "[No raw text extracted]"}
                </div>
              </div>

              {/* Middle Column: Extracted Entities & Inline Edit (5 cols) */}
              <div className="lg:col-span-5 glass-panel p-6 rounded-3xl border border-white/5 space-y-5">
                <div className="flex items-center justify-between border-b border-white/5 pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center space-x-2">
                      <Edit3 className="w-4 h-4 text-cyan-400" />
                      <span>Extracted Financial Entities</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Verify or edit values. All changes generate audit trail records.
                    </p>
                  </div>
                  <button
                    onClick={handleSaveCorrection}
                    disabled={isSavingCorrection}
                    className="flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 transition-all shadow-md shadow-indigo-600/30"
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
                    <label className="text-slate-400 text-[11px] font-medium">Invoice Number</label>
                    <input
                      type="text"
                      value={editForm.invoice_number || ""}
                      onChange={(e) => setEditForm({ ...editForm, invoice_number: e.target.value })}
                      className="mt-1 w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono focus:border-indigo-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 text-[11px] font-medium">Invoice Date</label>
                    <input
                      type="text"
                      value={editForm.invoice_date || ""}
                      onChange={(e) => setEditForm({ ...editForm, invoice_date: e.target.value })}
                      className="mt-1 w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono focus:border-indigo-500 outline-none"
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="text-slate-400 text-[11px] font-medium">Supplier / Vendor Name</label>
                    <input
                      type="text"
                      value={editForm.supplier_name || ""}
                      onChange={(e) => setEditForm({ ...editForm, supplier_name: e.target.value })}
                      className="mt-1 w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white focus:border-indigo-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 text-[11px] font-medium">Subtotal Amount</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editForm.subtotal ?? ""}
                      onChange={(e) => setEditForm({ ...editForm, subtotal: parseFloat(e.target.value) || 0 })}
                      className="mt-1 w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono focus:border-indigo-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 text-[11px] font-medium">Tax Amount</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editForm.tax_amount ?? ""}
                      onChange={(e) => setEditForm({ ...editForm, tax_amount: parseFloat(e.target.value) || 0 })}
                      className="mt-1 w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono focus:border-indigo-500 outline-none"
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="text-slate-400 text-[11px] font-medium">Total Payable Amount</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editForm.total_amount ?? ""}
                      onChange={(e) => setEditForm({ ...editForm, total_amount: parseFloat(e.target.value) || 0 })}
                      className="mt-1 w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono font-bold text-sm text-emerald-400 focus:border-indigo-500 outline-none"
                    />
                  </div>
                </div>

                {/* Line Items Table */}
                <div className="pt-2">
                  <h4 className="text-xs font-semibold text-slate-300 flex items-center justify-between mb-2">
                    <span className="flex items-center space-x-1.5">
                      <TableIcon className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Line Items ({editForm.line_items?.length || 0})</span>
                    </span>
                  </h4>

                  <div className="max-h-56 overflow-y-auto rounded-xl border border-white/5 bg-slate-950/60">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-900/80 text-slate-400 border-b border-white/5">
                        <tr>
                          <th className="py-2 px-3">Description</th>
                          <th className="py-2 px-2 text-right">Qty</th>
                          <th className="py-2 px-2 text-right">Unit $</th>
                          <th className="py-2 px-3 text-right">Total $</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {editForm.line_items && editForm.line_items.length > 0 ? (
                          editForm.line_items.map((item, idx) => (
                            <tr key={idx} className="hover:bg-white/5">
                              <td className="py-2 px-3 text-slate-200">{item.description}</td>
                              <td className="py-2 px-2 text-right font-mono text-slate-400">{item.quantity}</td>
                              <td className="py-2 px-2 text-right font-mono text-slate-400">${item.unit_price.toFixed(2)}</td>
                              <td className="py-2 px-3 text-right font-mono text-emerald-400">${item.total_price.toFixed(2)}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={4} className="py-4 text-center text-slate-500">
                              No tabular line items parsed for this document.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Right Column: Validation Flags & Audit History (3 cols) */}
              <div className="lg:col-span-3 space-y-6">
                {/* Validation Status Card */}
                <div className="glass-panel p-6 rounded-3xl border border-white/5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-white flex items-center space-x-2">
                      <ShieldAlert className="w-4 h-4 text-amber-400" />
                      <span>Validation Gate</span>
                    </h3>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-mono font-medium ${
                        docDetail.validation?.is_valid
                          ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                          : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                      }`}
                    >
                      {docDetail.validation?.is_valid ? "VALID" : "FLAGGED"}
                    </span>
                  </div>

                  {/* Rules list */}
                  <div className="space-y-2">
                    {docDetail.validation?.rules?.map((rule, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl border text-xs space-y-1 ${
                          rule.passed
                            ? "bg-emerald-950/20 border-emerald-500/20 text-emerald-300"
                            : "bg-rose-950/20 border-rose-500/20 text-rose-300"
                        }`}
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span>{rule.rule_name}</span>
                          <span>{rule.passed ? "PASS" : "FAIL"}</span>
                        </div>
                        <p className="text-[11px] opacity-80 leading-snug">{rule.message}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Audit Trail Card */}
                <div className="glass-panel p-6 rounded-3xl border border-white/5 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center space-x-2">
                    <History className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Audit Log History</span>
                  </h4>

                  <div className="max-h-56 overflow-y-auto divide-y divide-white/5 text-[11px]">
                    {docDetail.audit_logs && docDetail.audit_logs.length > 0 ? (
                      docDetail.audit_logs.map((log) => (
                        <div key={log.id} className="py-2.5 space-y-1">
                          <div className="flex items-center justify-between text-slate-400">
                            <span className="font-mono text-indigo-400">{log.field_name}</span>
                            <span>{new Date(log.timestamp).toLocaleTimeString()}</span>
                          </div>
                          <div className="text-slate-300">
                            <span className="line-through text-rose-400/80 mr-2">{log.old_value || "null"}</span>
                            <span className="text-emerald-400 font-medium">{log.new_value}</span>
                          </div>
                          <div className="text-[10px] text-slate-500">By: {log.performed_by}</div>
                        </div>
                      ))
                    ) : (
                      <p className="py-3 text-slate-500 text-center">No manual edits recorded yet.</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* VIEW 4: HYBRID SEARCH */}
      {currentView === "search" && (
        <div className="glass-panel p-8 rounded-3xl border border-white/5 space-y-6">
          <div className="max-w-2xl">
            <h2 className="text-xl font-bold text-white tracking-tight flex items-center space-x-2.5">
              <Search className="w-5 h-5 text-indigo-400" />
              <span>Hybrid Semantic & Keyword Search</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Search across structured entity extractions and full raw text using SQL filtering combined with vector semantic similarity.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-500" />
              <input
                type="text"
                placeholder="Search vendor, invoice #, line items, or natural questions ('find cloud server invoices')..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleExecuteSearch()}
                className="w-full bg-slate-900 border border-white/10 rounded-2xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:border-indigo-500 outline-none"
              />
            </div>

            <button
              onClick={handleExecuteSearch}
              disabled={isSearching}
              className="flex items-center space-x-2 px-6 py-2.5 rounded-2xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 transition-all shadow-lg shadow-indigo-600/25"
            >
              {isSearching ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>Search Repository</span>
            </button>
          </div>

          {/* Results list */}
          <div className="pt-4 space-y-3">
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Search Results ({searchResults.length})
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {searchResults.map((res) => (
                <div
                  key={res.id}
                  onClick={() => handleSelectDoc(res.id)}
                  className="glass-card p-5 rounded-2xl cursor-pointer transition-all hover:scale-[1.01] space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white truncate max-w-xs">{res.filename}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                      Score: {(res.search_score * 100).toFixed(1)}%
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-400">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Vendor</span>
                      <span className="text-slate-200 font-medium truncate block">{res.supplier_name || "—"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Invoice #</span>
                      <span className="text-slate-200 font-mono block">{res.invoice_number || "—"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Date</span>
                      <span className="text-slate-200 block">{res.invoice_date || "—"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Total</span>
                      <span className="text-emerald-400 font-bold block">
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
