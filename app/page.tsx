"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Upload,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  AlertTriangle,
  CheckCircle2,
  Layers,
  Table as TableIcon,
  RefreshCw,
  Search,
  Check,
  Edit3,
  Save,
  ShieldAlert,
  X,
  Zap,
  Sparkles,
  ChevronRight,
  History,
  Cpu,
  Download,
  Trash2,
  Plus,
  GitCompare,
  ArrowRight,
  FileCode,
  FileCheck
} from "lucide-react";

interface LineItem {
  description: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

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
  line_items?: LineItem[];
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

interface SampleFile {
  filename: string;
  title: string;
  type: string;
  desc: string;
}

interface ReconciliationResult {
  source_doc: string;
  target_doc: string;
  is_reconciled: boolean;
  match_score: number;
  discrepancies: string[];
  reconciled_fields: Record<string, any>;
}

export default function VacaskyDocumentIntelligence() {
  const [isMounted, setIsMounted] = useState(false);
  const [currentView, setCurrentView] = useState<"upload" | "documents" | "inspector" | "search" | "reconcile">("upload");
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [docDetail, setDocDetail] = useState<DocumentDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);

  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobProgress, setJobProgress] = useState<number>(0);
  const [jobStatus, setJobStatus] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sample files state
  const [samples, setSamples] = useState<SampleFile[]>([]);
  const [loadingSample, setLoadingSample] = useState<string | null>(null);

  // Correction form state
  const [editForm, setEditForm] = useState<ExtractionData>({});
  const [isSavingCorrection, setIsSavingCorrection] = useState(false);
  const [isReprocessing, setIsReprocessing] = useState(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchStatusFilter, setSearchStatusFilter] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Document list filter
  const [statusFilter, setStatusFilter] = useState("");

  // Reconciliation state
  const [reconcileDocA, setReconcileDocA] = useState<string>("");
  const [reconcileDocB, setReconcileDocB] = useState<string>("");
  const [reconcileResult, setReconcileResult] = useState<ReconciliationResult | null>(null);
  const [isReconciling, setIsReconciling] = useState(false);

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

  // Fetch available sample files
  const fetchSamples = async () => {
    try {
      const res = await fetch("/api/sample");
      if (res.ok) {
        const data = await res.json();
        setSamples(data.samples || []);
      }
    } catch (err) {
      console.error("Failed to load samples", err);
    }
  };

  useEffect(() => {
    setIsMounted(true);
    checkBackendHealth();
    fetchDocuments();
    fetchSamples();
    const interval = setInterval(checkBackendHealth, 15000);
    return () => clearInterval(interval);
  }, []);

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
            addToast("success", "Processing Complete", "Document parsed, verified, and indexed.");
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
          setEditForm({
            ...data.extraction,
            line_items: data.extraction.line_items ? [...data.extraction.line_items] : []
          });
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

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setSelectedFile(e.dataTransfer.files[0]);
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
        addToast("info", "Intake Queued", `Job #${data.job_id.slice(0, 10)} scheduled for extraction.`);
      } else {
        addToast("error", "Upload Rejected", data.error || "Unable to queue document.");
      }
    } catch (err: any) {
      addToast("error", "Service Offline", "Microservice on port 8000 is not reachable.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleLoadSample = async (filename: string) => {
    setLoadingSample(filename);
    try {
      const res = await fetch("/api/sample", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename }),
      });
      const data = await res.json();
      if (res.ok && data.job_id) {
        setActiveJobId(data.job_id);
        addToast("info", "Sample Queued", `Testing pipeline with ${filename}...`);
      } else {
        addToast("error", "Sample Load Failed", data.error || "Could not queue sample.");
      }
    } catch (err: any) {
      addToast("error", "Error", err.message);
    } finally {
      setLoadingSample(null);
    }
  };

  const handleDeleteDoc = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete '${name}'? This removes all extracted data and search vectors.`)) {
      return;
    }

    try {
      const res = await fetch(`/api/documents/${id}`, { method: "DELETE" });
      if (res.ok) {
        addToast("success", "Deleted", `Document '${name}' removed.`);
        setDocuments((prev) => prev.filter((d) => d.id !== id));
        if (selectedDocId === id) {
          setSelectedDocId(null);
          setDocDetail(null);
        }
      } else {
        addToast("error", "Delete Failed", "Could not delete document.");
      }
    } catch (err: any) {
      addToast("error", "Error", err.message);
    }
  };

  const handleReprocess = async () => {
    if (!selectedDocId) return;
    setIsReprocessing(true);
    try {
      const res = await fetch(`/api/documents/${selectedDocId}/reprocess`, { method: "POST" });
      const data = await res.json();
      if (res.ok && data.job_id) {
        setActiveJobId(data.job_id);
        addToast("info", "Reprocessing Started", "Re-running LLM extraction and mathematical validation...");
      } else {
        addToast("error", "Reprocess Failed", data.error || "Unable to reprocess.");
      }
    } catch (err: any) {
      addToast("error", "Error", err.message);
    } finally {
      setIsReprocessing(false);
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

  const handleExportJSON = () => {
    if (!docDetail) return;
    const blob = new Blob([JSON.stringify(docDetail, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${docDetail.filename.replace(/\.[^/.]+$/, "")}_extracted.json`;
    a.click();
    URL.revokeObjectURL(url);
    addToast("info", "Exported", "Extracted structured JSON downloaded.");
  };

  // Line item editing helpers
  const handleAddLineItem = () => {
    const newItem: LineItem = { description: "New Item", quantity: 1, unit_price: 0, total_price: 0 };
    setEditForm((prev) => ({
      ...prev,
      line_items: [...(prev.line_items || []), newItem]
    }));
  };

  const handleRemoveLineItem = (index: number) => {
    setEditForm((prev) => ({
      ...prev,
      line_items: (prev.line_items || []).filter((_, i) => i !== index)
    }));
  };

  const handleUpdateLineItem = (index: number, field: keyof LineItem, value: any) => {
    setEditForm((prev) => {
      const items = [...(prev.line_items || [])];
      items[index] = { ...items[index], [field]: value };
      if (field === "quantity" || field === "unit_price") {
        const qty = field === "quantity" ? Number(value) || 0 : items[index].quantity;
        const price = field === "unit_price" ? Number(value) || 0 : items[index].unit_price;
        items[index].total_price = Number((qty * price).toFixed(2));
      }
      return { ...prev, line_items: items };
    });
  };

  const handleExecuteSearch = async () => {
    setIsSearching(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.set("q", searchQuery);
      if (searchStatusFilter) params.set("status", searchStatusFilter);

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

  const handleRunReconciliation = async () => {
    if (!reconcileDocA || !reconcileDocB) {
      addToast("warning", "Select Documents", "Please select both an invoice and statement document to compare.");
      return;
    }
    if (reconcileDocA === reconcileDocB) {
      addToast("warning", "Select Different Documents", "Please select two distinct documents for reconciliation.");
      return;
    }

    setIsReconciling(true);
    try {
      const res = await fetch("/api/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoice_doc_id: reconcileDocA,
          statement_doc_id: reconcileDocB,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setReconcileResult(data);
        addToast(
          data.is_reconciled ? "success" : "warning",
          data.is_reconciled ? "Reconciled" : "Discrepancy Found",
          `Match Score: ${(Number(data.match_score || 0) * 100).toFixed(1)}%`
        );
      } else {
        addToast("error", "Reconciliation Failed", data.error || "Unable to reconcile documents.");
      }
    } catch (err: any) {
      addToast("error", "Error", err.message);
    } finally {
      setIsReconciling(false);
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

      {/* Vacasky Interactive KPI Highlights */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
        <div
          onClick={() => {
            setStatusFilter("");
            setCurrentView("documents");
          }}
          className="vacasky-surface p-6 rounded-3xl space-y-3 cursor-pointer hover:border-blue-400 hover:shadow-md transition-all group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider group-hover:text-blue-600">Repository</span>
            <div className="p-2.5 rounded-2xl bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white transition-all">
              <Layers className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold text-slate-900 tracking-tight">{totalCount}</span>
            <span className="text-xs text-slate-500 font-medium">files indexed</span>
          </div>
          <p className="text-xs text-slate-500 flex items-center space-x-1">
            <span>Click to view all</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
          </p>
        </div>

        <div
          onClick={() => {
            setStatusFilter("COMPLETED");
            setCurrentView("documents");
          }}
          className="vacasky-surface p-6 rounded-3xl space-y-3 cursor-pointer hover:border-emerald-400 hover:shadow-md transition-all group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider group-hover:text-emerald-600">Auto-Validated</span>
            <div className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white transition-all">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold text-emerald-600 tracking-tight">{completedCount}</span>
            <span className="text-xs text-emerald-700 font-medium">100% Math Match</span>
          </div>
          <p className="text-xs text-slate-500 flex items-center space-x-1">
            <span>Filter valid files</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
          </p>
        </div>

        <div
          onClick={() => {
            setStatusFilter("REVIEW_REQUIRED");
            setCurrentView("documents");
          }}
          className="vacasky-surface p-6 rounded-3xl space-y-3 cursor-pointer hover:border-amber-400 hover:shadow-md transition-all group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider group-hover:text-amber-600">Review Required</span>
            <div className="p-2.5 rounded-2xl bg-amber-50 text-amber-600 group-hover:bg-amber-600 group-hover:text-white transition-all">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold text-amber-600 tracking-tight">{reviewRequiredCount}</span>
            <span className="text-xs text-amber-700 font-medium">Discrepancy</span>
          </div>
          <p className="text-xs text-slate-500 flex items-center space-x-1">
            <span>Inspect flagged files</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
          </p>
        </div>

        <div
          onClick={() => {
            checkBackendHealth();
            addToast("info", "Engine Status", backendOnline ? "FastAPI backend is responsive on port 8000." : "Microservice offline.");
          }}
          className="vacasky-surface p-6 rounded-3xl space-y-3 cursor-pointer hover:border-purple-400 hover:shadow-md transition-all group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider group-hover:text-purple-600">AI LLM Engine</span>
            <div className="p-2.5 rounded-2xl bg-purple-50 text-purple-600 group-hover:bg-purple-600 group-hover:text-white transition-all">
              <Cpu className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline space-x-1.5">
            <span className="text-lg font-bold text-purple-900 tracking-tight">Qwen 2.5 3B</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-purple-100 text-purple-700 font-bold">TUNED</span>
          </div>
          <div className="flex items-center space-x-2">
            <span className={`w-2 h-2 rounded-full ${backendOnline ? "bg-emerald-500 animate-pulse" : "bg-rose-500"}`} />
            <span className="text-xs text-slate-600 font-medium">
              {backendOnline ? "Microservice Live (8000)" : "Microservice Offline"}
            </span>
          </div>
        </div>
      </div>

      {/* Vacasky Segmented Floating Navigation Bar */}
      <div className="flex items-center justify-between flex-wrap gap-4 p-2 bg-white rounded-full border border-slate-200/80 shadow-sm">
        <div className="flex items-center space-x-1 sm:space-x-2 overflow-x-auto">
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
            <Edit3 className="w-4 h-4" />
            <span>Review Inspector</span>
            {selectedDocId && (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse ml-0.5" />
            )}
          </button>

          <button
            onClick={() => setCurrentView("reconcile")}
            className={`flex items-center space-x-2 px-5 py-2.5 rounded-full text-xs font-bold transition-all ${
              currentView === "reconcile"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/25"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/70"
            }`}
          >
            <GitCompare className="w-4 h-4" />
            <span>Cross-Reconciliation</span>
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
          onClick={() => {
            fetchDocuments();
            checkBackendHealth();
            addToast("info", "Refreshed", "Document records and engine status updated.");
          }}
          className="flex items-center space-x-1.5 px-4 py-2 rounded-full text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-all mr-2"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* VIEW 1: UPLOAD & INTAKE */}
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

              {/* Working HTML5 Drag & Drop Area */}
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-3xl p-10 flex flex-col items-center justify-center cursor-pointer transition-all duration-300 ${
                  isDragging
                    ? "border-blue-600 bg-blue-100/60 scale-[1.01]"
                    : selectedFile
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
                  <div className="text-center space-y-2">
                    <p className="text-base font-bold text-slate-900">{selectedFile.name}</p>
                    <p className="text-xs text-blue-600 font-semibold">
                      {(selectedFile.size / 1024).toFixed(1)} KB — Ready to Process
                    </p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedFile(null);
                      }}
                      className="inline-flex items-center space-x-1 px-3 py-1 rounded-full text-xs font-semibold bg-slate-200 hover:bg-slate-300 text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Choose Different File</span>
                    </button>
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

              {/* Supported format badges & submit button */}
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
                    <span>1. Magic-Bytes</span>
                    <span>2. Text & OCR</span>
                    <span>3. Qwen Extraction</span>
                    <span>4. Math Verification</span>
                  </div>
                </div>
              )}

              {/* 1-Click Benchmark Test Documents */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center space-x-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    <span>Quick Test with Benchmark Datasets</span>
                  </h4>
                  <span className="text-[11px] text-slate-400">1-click test</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {samples.map((s) => (
                    <div
                      key={s.filename}
                      onClick={() => handleLoadSample(s.filename)}
                      className="p-3.5 rounded-2xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 cursor-pointer transition-all flex items-center justify-between group"
                    >
                      <div className="space-y-0.5 min-w-0 pr-2">
                        <p className="text-xs font-bold text-slate-900 group-hover:text-blue-600 truncate">{s.title}</p>
                        <p className="text-[11px] text-slate-500 truncate">{s.desc}</p>
                      </div>
                      <button
                        disabled={loadingSample === s.filename}
                        className="px-3 py-1.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 group-hover:bg-blue-600 group-hover:text-white transition-all flex-shrink-0"
                      >
                        {loadingSample === s.filename ? "Loading..." : "Test"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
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
                    <Check className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-900">Schema Constraints:</span>
                    <p className="text-slate-500 text-[11px]">Uncertain or absent fields emit explicit null.</p>
                  </div>
                </div>

                <div className="flex items-start space-x-3 text-xs">
                  <div className="p-1 rounded-full bg-blue-50 text-blue-600 mt-0.5">
                    <Check className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-900">Mathematical Verification:</span>
                    <p className="text-slate-500 text-[11px]">Verifies subtotal + tax == total and item sums.</p>
                  </div>
                </div>

                <div className="flex items-start space-x-3 text-xs">
                  <div className="p-1 rounded-full bg-blue-50 text-blue-600 mt-0.5">
                    <Check className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-900">Audit Trail History:</span>
                    <p className="text-slate-500 text-[11px]">Every human override is logged with user and timestamp.</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Ingested List with Delete and Inspect */}
            <div className="vacasky-surface p-6 rounded-3xl space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Recently Ingested</h4>
                <span className="text-[11px] text-slate-400 font-medium">{documents.length} total</span>
              </div>
              <div className="divide-y divide-slate-100">
                {documents.slice(0, 5).map((doc) => (
                  <div
                    key={doc.id}
                    className="py-3 flex items-center justify-between group"
                  >
                    <div
                      onClick={() => handleSelectDoc(doc.id)}
                      className="flex items-center space-x-2.5 min-w-0 cursor-pointer flex-1"
                    >
                      <FileText className="w-4 h-4 text-slate-400 group-hover:text-blue-600 flex-shrink-0" />
                      <span className="text-xs font-medium text-slate-700 truncate group-hover:text-blue-600">{doc.filename}</span>
                    </div>

                    <div className="flex items-center space-x-2 ml-2">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          doc.status === "COMPLETED"
                            ? "bg-emerald-50 text-emerald-700"
                            : doc.status === "REVIEW_REQUIRED"
                            ? "bg-amber-50 text-amber-800"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {doc.status === "COMPLETED" ? "VALID" : doc.status === "REVIEW_REQUIRED" ? "FLAGGED" : doc.status}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteDoc(doc.id, doc.filename);
                        }}
                        className="text-slate-300 hover:text-rose-600 transition-colors p-1"
                        title="Delete document"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: DOCUMENTS REPOSITORY */}
      {currentView === "documents" && (
        <div className="vacasky-surface p-8 rounded-3xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">Indexed Documents Repository</h2>
              <p className="text-xs text-slate-500 mt-1">Review all financial documents stored in SQLite WAL database with extraction state.</p>
            </div>
            <div className="flex items-center space-x-3">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-slate-50 text-xs text-slate-700 font-semibold border border-slate-200 rounded-full px-4 py-2 outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All Statuses ({documents.length})</option>
                <option value="COMPLETED">Completed / Valid ({completedCount})</option>
                <option value="REVIEW_REQUIRED">Review Required ({reviewRequiredCount})</option>
                <option value="FAILED">Failed</option>
              </select>

              <button
                onClick={() => setCurrentView("upload")}
                className="flex items-center space-x-1.5 px-4 py-2 rounded-full text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-md shadow-blue-600/20"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Upload New</span>
              </button>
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
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {documents
                  .filter((d) => !statusFilter || d.status === statusFilter)
                  .map((doc) => (
                    <tr
                      key={doc.id}
                      className="hover:bg-blue-50/40 transition-colors cursor-pointer group"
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
                      <td className="py-4 px-4 text-right space-x-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectDoc(doc.id);
                          }}
                          className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-full text-blue-600 hover:bg-blue-50 font-bold"
                        >
                          <span>Inspect</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteDoc(doc.id, doc.filename);
                          }}
                          className="p-1.5 rounded-full text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          title="Delete document"
                        >
                          <Trash2 className="w-4 h-4" />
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
            <div className="space-y-6">
              {/* Header with actions */}
              <div className="vacasky-surface p-6 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center space-x-3">
                  <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200/60 flex items-center justify-center text-blue-600">
                    <FileText className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{docDetail.filename}</h3>
                    <p className="text-xs text-slate-500">
                      ID: {docDetail.id} • {(docDetail.file_size / 1024).toFixed(1)} KB • {docDetail.total_pages} page(s)
                    </p>
                  </div>
                </div>

                <div className="flex items-center flex-wrap gap-2">
                  <button
                    onClick={handleExportJSON}
                    className="flex items-center space-x-1.5 px-4 py-2 rounded-full text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-all"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export JSON</span>
                  </button>

                  <button
                    onClick={handleReprocess}
                    disabled={isReprocessing || Boolean(activeJobId)}
                    className="flex items-center space-x-1.5 px-4 py-2 rounded-full text-xs font-bold bg-purple-50 hover:bg-purple-100 text-purple-700 transition-all disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isReprocessing ? "animate-spin" : ""}`} />
                    <span>Reprocess with AI</span>
                  </button>

                  <button
                    onClick={() => handleDeleteDoc(docDetail.id, docDetail.filename)}
                    className="flex items-center space-x-1.5 px-4 py-2 rounded-full text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              {/* 3-Column Inspection Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Column: Raw Text & OCR (4 cols) */}
                <div className="lg:col-span-4 vacasky-surface p-6 rounded-3xl space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
                      <FileText className="w-4 h-4 text-blue-600" />
                      <span>Raw Extracted Text</span>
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
                        placeholder="e.g. INV-2026-001"
                        className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-mono font-semibold focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-slate-500 text-[11px] font-semibold">Invoice Date</label>
                      <input
                        type="text"
                        value={editForm.invoice_date || ""}
                        onChange={(e) => setEditForm({ ...editForm, invoice_date: e.target.value })}
                        placeholder="YYYY-MM-DD"
                        className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-mono font-semibold focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>

                    <div className="col-span-2">
                      <label className="text-slate-500 text-[11px] font-semibold">Supplier / Vendor Name</label>
                      <input
                        type="text"
                        value={editForm.supplier_name || ""}
                        onChange={(e) => setEditForm({ ...editForm, supplier_name: e.target.value })}
                        placeholder="e.g. Nexus Cloud Technologies"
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
                        placeholder="0.00"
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
                        placeholder="0.00"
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
                        placeholder="0.00"
                        className="mt-1 w-full bg-blue-50/60 border border-blue-200 rounded-xl px-3 py-2 text-blue-900 font-mono font-bold text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                  </div>

                  {/* Interactive Editable Line Items Table */}
                  <div className="pt-2">
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-xs font-bold text-slate-800 flex items-center space-x-1.5">
                        <TableIcon className="w-4 h-4 text-blue-600" />
                        <span>Line Items ({editForm.line_items?.length || 0})</span>
                      </h4>
                      <button
                        type="button"
                        onClick={handleAddLineItem}
                        className="flex items-center space-x-1 px-3 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 transition-all"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Item</span>
                      </button>
                    </div>

                    <div className="max-h-64 overflow-y-auto rounded-2xl border border-slate-200 bg-white">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold sticky top-0">
                          <tr>
                            <th className="py-2.5 px-3">Description</th>
                            <th className="py-2.5 px-2 text-right">Qty</th>
                            <th className="py-2.5 px-2 text-right">Unit $</th>
                            <th className="py-2.5 px-2 text-right">Total $</th>
                            <th className="py-2.5 px-2 text-center w-8"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {editForm.line_items && editForm.line_items.length > 0 ? (
                            editForm.line_items.map((item, idx) => (
                              <tr key={idx} className="hover:bg-slate-50">
                                <td className="py-2 px-3">
                                  <input
                                    type="text"
                                    value={item.description}
                                    onChange={(e) => handleUpdateLineItem(idx, "description", e.target.value)}
                                    className="w-full bg-transparent border-b border-transparent focus:border-blue-500 outline-none font-medium text-slate-800"
                                  />
                                </td>
                                <td className="py-2 px-2 text-right">
                                  <input
                                    type="number"
                                    value={item.quantity}
                                    onChange={(e) => handleUpdateLineItem(idx, "quantity", e.target.value)}
                                    className="w-14 text-right bg-transparent border-b border-transparent focus:border-blue-500 outline-none font-mono text-slate-600"
                                  />
                                </td>
                                <td className="py-2 px-2 text-right">
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={item.unit_price}
                                    onChange={(e) => handleUpdateLineItem(idx, "unit_price", e.target.value)}
                                    className="w-20 text-right bg-transparent border-b border-transparent focus:border-blue-500 outline-none font-mono text-slate-600"
                                  />
                                </td>
                                <td className="py-2 px-2 text-right font-mono font-bold text-emerald-600">
                                  ${Number(item.total_price || 0).toFixed(2)}
                                </td>
                                <td className="py-2 px-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveLineItem(idx)}
                                    className="text-slate-300 hover:text-rose-600 transition-colors"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={5} className="py-4 text-center text-slate-400">
                                No line items entered. Click "+ Add Item" to define items.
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
                            <div className="text-slate-800 break-words">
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
            </div>
          ) : null}
        </div>
      )}

      {/* VIEW 4: CROSS-FILE RECONCILIATION */}
      {currentView === "reconcile" && (
        <div className="vacasky-surface p-8 sm:p-10 rounded-3xl space-y-6">
          <div className="max-w-2xl">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center space-x-2.5">
              <GitCompare className="w-5 h-5 text-blue-600" />
              <span>Cross-Document Financial Reconciliation</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Select an Invoice and a Bank Statement / Ledger to verify cross-system matching of amounts, dates, and item charges.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-6 rounded-3xl border border-slate-200 bg-slate-50/50 space-y-3">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">Source Document A (e.g. Invoice PDF)</label>
              <select
                value={reconcileDocA}
                onChange={(e) => setReconcileDocA(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-2xl px-4 py-3 text-xs font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Choose Document A...</option>
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.filename} ({d.file_type}, {d.status})
                  </option>
                ))}
              </select>
            </div>

            <div className="p-6 rounded-3xl border border-slate-200 bg-slate-50/50 space-y-3">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">Target Document B (e.g. Statement XLSX)</label>
              <select
                value={reconcileDocB}
                onChange={(e) => setReconcileDocB(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-2xl px-4 py-3 text-xs font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Choose Document B...</option>
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.filename} ({d.file_type}, {d.status})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              onClick={handleRunReconciliation}
              disabled={isReconciling || !reconcileDocA || !reconcileDocB}
              className="flex items-center space-x-2 px-8 py-3.5 rounded-full text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition-all shadow-md shadow-blue-600/20"
            >
              {isReconciling ? <RefreshCw className="w-4 h-4 animate-spin" /> : <GitCompare className="w-4 h-4" />}
              <span>Execute Cross-Reconciliation</span>
            </button>
          </div>

          {/* Reconciliation Output */}
          {reconcileResult && (
            <div className="pt-6 border-t border-slate-100 space-y-6">
              <div className="flex items-center justify-between p-6 rounded-3xl bg-slate-50 border border-slate-200">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Reconciliation Comparison</span>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {reconcileResult.source_doc} <span className="text-blue-600 font-bold">vs</span> {reconcileResult.target_doc}
                  </h3>
                </div>
                <span
                  className={`text-xs px-4 py-1.5 rounded-full font-bold ${
                    reconcileResult.is_reconciled
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {reconcileResult.is_reconciled ? "RECONCILED" : "DISCREPANCY"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-1">
                  <span className="text-slate-400 block font-semibold uppercase text-[10px]">Match Score</span>
                  <span className="text-2xl font-black text-blue-600 font-mono">
                    {(Number(reconcileResult.match_score || 0) * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-1">
                  <span className="text-slate-400 block font-semibold uppercase text-[10px]">Reconciled Fields</span>
                  <span className="text-2xl font-black text-emerald-600 font-mono">
                    {Object.keys(reconcileResult.reconciled_fields || {}).length}
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-1">
                  <span className="text-slate-400 block font-semibold uppercase text-[10px]">Discrepancies Flagged</span>
                  <span className={`text-2xl font-black font-mono ${reconcileResult.discrepancies.length === 0 ? "text-emerald-600" : "text-amber-600"}`}>
                    {reconcileResult.discrepancies.length}
                  </span>
                </div>
              </div>

              {/* Discrepancies */}
              {reconcileResult.discrepancies.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-amber-800 uppercase tracking-wider flex items-center space-x-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span>Discrepancies Requiring Review:</span>
                  </h4>
                  <div className="space-y-2">
                    {reconcileResult.discrepancies.map((disc, i) => (
                      <div key={i} className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 text-amber-950 text-xs font-medium">
                        {disc}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Matched Fields Table */}
              {Object.keys(reconcileResult.reconciled_fields || {}).length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Matched Fields:</h4>
                  <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-4">Field</th>
                          <th className="py-2.5 px-4">Reconciled Value</th>
                          <th className="py-2.5 px-4 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {Object.entries(reconcileResult.reconciled_fields || {}).map(([key, val]) => (
                          <tr key={key}>
                            <td className="py-3 px-4 font-mono font-bold text-blue-600">{key}</td>
                            <td className="py-3 px-4 text-slate-800 font-medium">{String(val)}</td>
                            <td className="py-3 px-4 text-right">
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                MATCH
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW 5: HYBRID SEARCH */}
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

            <select
              value={searchStatusFilter}
              onChange={(e) => setSearchStatusFilter(e.target.value)}
              className="bg-slate-50 text-xs text-slate-700 font-semibold border border-slate-200 rounded-full px-4 py-3.5 outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Statuses</option>
              <option value="COMPLETED">Completed</option>
              <option value="REVIEW_REQUIRED">Review Required</option>
              <option value="FAILED">Failed</option>
            </select>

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
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Search Results ({searchResults.length})
              </h4>
              {searchResults.length > 0 && (
                <button
                  onClick={() => setSearchResults([])}
                  className="text-xs text-slate-400 hover:text-slate-600"
                >
                  Clear Results
                </button>
              )}
            </div>

            {searchResults.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8">
                {searchQuery ? "No documents matched your search query." : "Type a query above to search structured fields or raw text."}
              </p>
            ) : (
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
                        Match: {(Number(res.search_score || 0) * 100).toFixed(1)}%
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
                          {res.total_amount ? `$${Number(res.total_amount).toFixed(2)}` : "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
