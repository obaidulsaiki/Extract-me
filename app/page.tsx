"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  FileText,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Trash2,
  Save,
  Download,
  Copy,
  Layers,
  Table as TableIcon,
  RefreshCw,
  Search,
  Check,
  Plus,
  Edit3,
  GitCompare,
  ArrowRight,
  ShieldAlert,
  X,
  Server,
  Zap,
  ChevronRight,
  History,
  Cpu
} from "lucide-react";

interface DocumentItem {
  id: string;
  filename: string;
  file_type: string;
  file_size: number;
  total_pages: number;
  status: "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED" | "REVIEW_REQUIRED";
  created_at: string;
}

interface ValidationRule {
  rule_name: string;
  passed: boolean;
  message: string;
}

interface ValidationData {
  is_valid: boolean;
  confidence_score: number;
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

interface LineItem {
  description: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

interface ExtractionData {
  invoice_number?: string;
  invoice_date?: string;
  supplier_name?: string;
  buyer_name?: string;
  subtotal?: number;
  tax_amount?: number;
  total_amount?: number;
  currency?: string;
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

interface SampleItem {
  filename: string;
  title: string;
  type: string;
  desc: string;
}

export default function DocIntelligenceEnterprise() {
  const [isMounted, setIsMounted] = useState(false);
  const [currentView, setCurrentView] = useState<"upload" | "documents" | "inspector" | "reconcile" | "search">("upload");
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [docDetail, setDocDetail] = useState<DocumentDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);

  // Upload & Drag-and-drop state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobProgress, setJobProgress] = useState(0);
  const [jobStatus, setJobStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Benchmark sample state
  const [samples, setSamples] = useState<SampleItem[]>([]);
  const [loadingSample, setLoadingSample] = useState<string | null>(null);

  // Correction form state
  const [editForm, setEditForm] = useState<ExtractionData>({});
  const [isSavingCorrection, setIsSavingCorrection] = useState(false);
  const [isReprocessing, setIsReprocessing] = useState(false);

  // Filter state
  const [statusFilter, setStatusFilter] = useState<string>("");

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchStatusFilter, setSearchStatusFilter] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Reconciliation state
  const [reconcileDocA, setReconcileDocA] = useState<string>("");
  const [reconcileDocB, setReconcileDocB] = useState<string>("");
  const [isReconciling, setIsReconciling] = useState(false);
  const [reconcileResult, setReconcileResult] = useState<any | null>(null);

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
          const data = await res.json();
          setJobProgress(data.progress || 0);
          setJobStatus(data.status);

          if (data.status === "COMPLETED") {
            clearInterval(interval);
            setActiveJobId(null);
            addToast("success", "Ingestion Complete", "Document parsed and verified successfully.");
            fetchDocuments();
            if (data.document_id) {
              loadDocumentDetail(data.document_id);
            }
          } else if (data.status === "FAILED") {
            clearInterval(interval);
            setActiveJobId(null);
            addToast("error", "Job Failed", data.error || "Extraction pipeline encountered an unrecoverable error.");
            fetchDocuments();
          }
        }
      } catch (err) {
        console.error("Failed to poll job status", err);
      }
    }, 1500);

    return () => clearInterval(interval);
  }, [activeJobId]);

  // Load document detail when selected
  const loadDocumentDetail = async (id: string) => {
    setIsLoadingDetail(true);
    try {
      const res = await fetch(`/api/documents/${id}`);
      if (res.ok) {
        const data = await res.json();
        setDocDetail(data);
        setSelectedDocId(id);
        if (data.extraction) {
          setEditForm({
            ...data.extraction,
            line_items: data.extraction.line_items || []
          });
        }
        setCurrentView("inspector");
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
    loadDocumentDetail(id);
  };

  // Drag and drop handlers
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
    const newItem: LineItem = { description: "New Line Item", quantity: 1, unit_price: 0, total_price: 0 };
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
        <div className="flex items-center space-x-3 text-palette-navy/70 font-semibold text-sm">
          <RefreshCw className="w-5 h-5 animate-spin text-palette-teal" />
          <span>Initializing Enterprise DocIntelligence Workspace...</span>
        </div>
      </div>
    );
  }

  return (
    <div suppressHydrationWarning className="space-y-6 max-w-7xl mx-auto">
      {/* Toast Notification Container */}
      <div suppressHydrationWarning className="fixed top-20 right-6 z-50 flex flex-col space-y-3 max-w-sm w-full pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start space-x-3 p-4 rounded-xl border shadow-lg bg-white transition-all duration-200 ${
              t.type === "success"
                ? "border-emerald-300 text-emerald-950"
                : t.type === "error"
                ? "border-rose-300 text-rose-950"
                : t.type === "warning"
                ? "border-amber-300 text-amber-950"
                : "border-palette-aqua text-palette-navy"
            }`}
          >
            <div className="flex-shrink-0 mt-0.5">
              {t.type === "success" && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
              {t.type === "error" && <AlertTriangle className="w-5 h-5 text-rose-600" />}
              {t.type === "warning" && <ShieldAlert className="w-5 h-5 text-amber-600" />}
              {t.type === "info" && <Server className="w-5 h-5 text-palette-teal" />}
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="text-xs font-bold uppercase tracking-wider">{t.title}</h4>
              <p className="text-xs text-palette-navy/80 mt-0.5 leading-relaxed">{t.message}</p>
            </div>
            <button
              onClick={() => removeToast(t.id)}
              className="text-palette-navy/40 hover:text-palette-navy transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Executive Command Overview Banner */}
      <div className="bg-palette-navy border border-palette-teal/30 rounded-2xl p-6 sm:p-8 text-white shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-md bg-palette-navy-light border border-palette-teal/40 text-xs font-semibold text-palette-aqua">
            <span>Enterprise Pipeline • Production Active</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-snug">
            Deterministic Financial Extraction & Cross-Validation
          </h1>
          <p className="text-xs sm:text-sm text-palette-aqua/80 leading-relaxed font-normal">
            Ingest invoices, receipts, and multi-sheet ledgers with zero hallucination. Local Ollama Qwen 2.5 3B with greedy decoding (temperature 0.0000) and automated arithmetic verification.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
          <button
            onClick={() => setCurrentView("upload")}
            className="btn-teal px-6 py-3 text-xs font-bold flex items-center justify-center space-x-2 shadow-sm"
          >
            <Upload className="w-4 h-4" />
            <span>Intake Document</span>
          </button>
          <button
            onClick={() => {
              fetchDocuments();
              checkBackendHealth();
              addToast("info", "Refreshed", "Live pipeline metrics synced.");
            }}
            className="px-5 py-3 rounded-lg border border-palette-teal/40 bg-palette-navy-light hover:bg-palette-teal/20 text-palette-aqua text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync State</span>
          </button>
        </div>
      </div>

      {/* Executive KPI Metric Highlights */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Metric 1 */}
        <div
          onClick={() => {
            setStatusFilter("");
            setCurrentView("documents");
          }}
          className="enterprise-card-interactive p-5 space-y-2 cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-palette-navy/70 uppercase tracking-wider group-hover:text-palette-teal">
              Repository
            </span>
            <div className="p-2 rounded-lg bg-palette-teal-light text-palette-teal">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold text-palette-navy tracking-tight">{totalCount}</span>
            <span className="text-xs text-palette-navy/60 font-medium">files indexed</span>
          </div>
          <p className="text-xs text-palette-teal font-medium flex items-center space-x-1 pt-1">
            <span>View repository</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
          </p>
        </div>

        {/* Metric 2 */}
        <div
          onClick={() => {
            setStatusFilter("COMPLETED");
            setCurrentView("documents");
          }}
          className="enterprise-card-interactive p-5 space-y-2 cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-palette-navy/70 uppercase tracking-wider group-hover:text-emerald-700">
              Auto-Validated
            </span>
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold text-emerald-700 tracking-tight">{completedCount}</span>
            <span className="text-xs text-emerald-800 font-semibold">100% Math Match</span>
          </div>
          <p className="text-xs text-palette-teal font-medium flex items-center space-x-1 pt-1">
            <span>Filter verified files</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
          </p>
        </div>

        {/* Metric 3 */}
        <div
          onClick={() => {
            setStatusFilter("REVIEW_REQUIRED");
            setCurrentView("documents");
          }}
          className="enterprise-card-interactive p-5 space-y-2 cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-palette-navy/70 uppercase tracking-wider group-hover:text-amber-700">
              Review Required
            </span>
            <div className="p-2 rounded-lg bg-amber-50 text-amber-700">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold text-amber-700 tracking-tight">{reviewRequiredCount}</span>
            <span className="text-xs text-amber-800 font-semibold">Discrepancy</span>
          </div>
          <p className="text-xs text-palette-teal font-medium flex items-center space-x-1 pt-1">
            <span>Inspect discrepancies</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
          </p>
        </div>

        {/* Metric 4 */}
        <div
          onClick={() => {
            checkBackendHealth();
            addToast("info", "Engine Status", backendOnline ? "FastAPI service active on port 8000." : "Microservice offline.");
          }}
          className="enterprise-card-interactive p-5 space-y-2 cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-palette-navy/70 uppercase tracking-wider group-hover:text-palette-teal">
              AI LLM Engine
            </span>
            <div className="p-2 rounded-lg bg-palette-teal-light text-palette-teal">
              <Cpu className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-lg font-bold text-palette-navy tracking-tight">Qwen 2.5 3B</span>
            <span className="badge-aqua px-2 py-0.5 rounded text-[10px]">Tuned</span>
          </div>
          <div className="flex items-center space-x-2 pt-1">
            <span className={`w-2 h-2 rounded-full ${backendOnline ? "bg-emerald-500 animate-pulse" : "bg-rose-500"}`} />
            <span className="text-xs text-palette-navy/70 font-medium">
              {backendOnline ? "Microservice Live (8000)" : "Microservice Offline"}
            </span>
          </div>
        </div>
      </div>

      {/* Segmented Enterprise Navigation Bar */}
      <div className="flex items-center justify-between flex-wrap gap-3 p-1.5 bg-white rounded-xl border border-[#d4dfe2] shadow-sm">
        <div className="flex items-center space-x-1.5 overflow-x-auto">
          <button
            onClick={() => setCurrentView("upload")}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              currentView === "upload"
                ? "bg-palette-teal text-white shadow-sm"
                : "text-palette-navy/70 hover:text-palette-navy hover:bg-palette-teal-light/50"
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload & Intake</span>
          </button>

          <button
            onClick={() => setCurrentView("documents")}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              currentView === "documents"
                ? "bg-palette-teal text-white shadow-sm"
                : "text-palette-navy/70 hover:text-palette-navy hover:bg-palette-teal-light/50"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Documents ({documents.length})</span>
          </button>

          <button
            onClick={() => setCurrentView("inspector")}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              currentView === "inspector"
                ? "bg-palette-teal text-white shadow-sm"
                : "text-palette-navy/70 hover:text-palette-navy hover:bg-palette-teal-light/50"
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Review Inspector</span>
            {selectedDocId && (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse ml-0.5" />
            )}
          </button>

          <button
            onClick={() => setCurrentView("reconcile")}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              currentView === "reconcile"
                ? "bg-palette-teal text-white shadow-sm"
                : "text-palette-navy/70 hover:text-palette-navy hover:bg-palette-teal-light/50"
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" />
            <span>Cross-Reconciliation</span>
          </button>

          <button
            onClick={() => setCurrentView("search")}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              currentView === "search"
                ? "bg-palette-teal text-white shadow-sm"
                : "text-palette-navy/70 hover:text-palette-navy hover:bg-palette-teal-light/50"
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Hybrid Search</span>
          </button>
        </div>

        <button
          onClick={() => {
            fetchDocuments();
            checkBackendHealth();
            addToast("info", "Refreshed", "State refreshed.");
          }}
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-palette-navy/70 hover:text-palette-navy hover:bg-palette-teal-light/50 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* VIEW 1: UPLOAD & INTAKE */}
      {currentView === "upload" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="enterprise-card p-6 sm:p-8 space-y-6">
              <div>
                <h2 className="text-lg font-bold text-palette-navy tracking-tight flex items-center space-x-2">
                  <Upload className="w-5 h-5 text-palette-teal" />
                  <span>Document Intake & Processing Queue</span>
                </h2>
                <p className="text-xs text-palette-navy/70 mt-1 leading-relaxed">
                  Drop multi-format business documents for optical parsing, Ollama Qwen 2.5 3B entity extraction, and mathematical verification.
                </p>
              </div>

              {/* Working HTML5 Drag & Drop Area */}
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer transition-all duration-200 ${
                  isDragging
                    ? "border-palette-teal bg-palette-teal-light/60 scale-[1.005]"
                    : selectedFile
                    ? "border-palette-teal bg-palette-aqua-tint"
                    : "border-palette-aqua hover:border-palette-teal bg-palette-aqua-tint/30 hover:bg-palette-aqua-tint/70"
                }`}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif,.xlsx,.xls,.csv"
                  className="hidden"
                />

                <div className="w-14 h-14 rounded-xl bg-white border border-palette-aqua flex items-center justify-center text-palette-teal shadow-xs mb-3">
                  <Upload className="w-7 h-7" />
                </div>

                {selectedFile ? (
                  <div className="text-center space-y-2">
                    <p className="text-sm font-bold text-palette-navy">{selectedFile.name}</p>
                    <p className="text-xs text-palette-teal font-semibold">
                      {(selectedFile.size / 1024).toFixed(1)} KB — Ready to Process
                    </p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedFile(null);
                      }}
                      className="inline-flex items-center space-x-1 px-3 py-1 rounded-md text-xs font-semibold bg-palette-platinum hover:bg-palette-platinum-dark text-palette-navy"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Choose Different File</span>
                    </button>
                  </div>
                ) : (
                  <div className="text-center space-y-1">
                    <p className="text-sm font-bold text-palette-navy">
                      Click to browse or drop your document here
                    </p>
                    <p className="text-xs text-palette-navy/60">
                      Supports PDF (digital & scanned), PNG, JPG, TIFF, Excel (.xlsx/.xls), and CSV
                    </p>
                  </div>
                )}
              </div>

              {/* Supported format badges & submit button */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-1">
                <div className="flex items-center space-x-2">
                  <span className="text-xs text-palette-navy/60 font-medium">Formats:</span>
                  <span className="badge-teal px-2 py-0.5 rounded text-[11px] font-bold">PDF</span>
                  <span className="badge-teal px-2 py-0.5 rounded text-[11px] font-bold">XLSX</span>
                  <span className="badge-teal px-2 py-0.5 rounded text-[11px] font-bold">CSV</span>
                  <span className="badge-teal px-2 py-0.5 rounded text-[11px] font-bold">OCR Image</span>
                </div>

                <button
                  onClick={handleUploadSubmit}
                  disabled={!selectedFile || isUploading}
                  className="w-full sm:w-auto btn-teal px-7 py-3 text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed shadow-sm flex items-center justify-center space-x-2"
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
                <div className="p-4 rounded-xl bg-palette-aqua-tint border border-palette-aqua space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-palette-navy flex items-center space-x-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-palette-teal" />
                      <span>Pipeline Status: {jobStatus || "PROCESSING"}</span>
                    </span>
                    <span className="text-palette-teal font-mono font-bold">{(jobProgress * 100).toFixed(0)}%</span>
                  </div>

                  <div className="w-full h-2 rounded-full bg-palette-platinum-dark overflow-hidden">
                    <div
                      className="h-full bg-palette-teal transition-all duration-300"
                      style={{ width: `${Math.max(15, jobProgress * 100)}%` }}
                    />
                  </div>

                  <div className="flex justify-between text-[11px] text-palette-navy/70 font-medium">
                    <span>1. Magic-Bytes</span>
                    <span>2. Text & OCR</span>
                    <span>3. Qwen Extraction</span>
                    <span>4. Math Verification</span>
                  </div>
                </div>
              )}

              {/* 1-Click Benchmark Test Documents */}
              <div className="pt-4 border-t border-[#d4dfe2] space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-palette-navy/70 uppercase tracking-wider flex items-center space-x-1.5">
                    <Server className="w-3.5 h-3.5 text-palette-teal" />
                    <span>Quick Test with Benchmark Datasets</span>
                  </h4>
                  <span className="text-[11px] text-palette-navy/50 font-medium">1-click test</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {samples.map((s) => (
                    <div
                      key={s.filename}
                      onClick={() => handleLoadSample(s.filename)}
                      className="p-3.5 rounded-xl border border-palette-aqua/70 hover:border-palette-teal hover:bg-palette-aqua-tint/50 cursor-pointer transition-all flex items-center justify-between group bg-white"
                    >
                      <div className="space-y-0.5 min-w-0 pr-2">
                        <p className="text-xs font-bold text-palette-navy group-hover:text-palette-teal truncate">{s.title}</p>
                        <p className="text-[11px] text-palette-navy/60 truncate">{s.desc}</p>
                      </div>
                      <button
                        disabled={loadingSample === s.filename}
                        className="px-3 py-1.5 rounded-md text-[11px] font-bold bg-palette-teal-light text-palette-teal group-hover:bg-palette-teal group-hover:text-white transition-all flex-shrink-0"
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
            <div className="enterprise-card p-6 space-y-4">
              <h3 className="text-sm font-bold text-palette-navy flex items-center space-x-2">
                <ShieldAlert className="w-4 h-4 text-palette-teal" />
                <span>Zero-Hallucination Guardrails</span>
              </h3>
              <p className="text-xs text-palette-navy/70 leading-relaxed font-normal">
                Every document is parsed using <strong>qwen2.5-invoice:3b</strong> with greedy decoding (temperature 0.0000), calibrated schema enforcement, and arithmetic cross-verification.
              </p>

              <div className="pt-2 border-t border-[#d4dfe2] space-y-3">
                <div className="flex items-start space-x-3 text-xs">
                  <div className="p-1 rounded bg-palette-teal-light text-palette-teal mt-0.5">
                    <Check className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-bold text-palette-navy">Schema Constraints:</span>
                    <p className="text-palette-navy/60 text-[11px]">Uncertain or absent fields emit explicit null.</p>
                  </div>
                </div>

                <div className="flex items-start space-x-3 text-xs">
                  <div className="p-1 rounded bg-palette-teal-light text-palette-teal mt-0.5">
                    <Check className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-bold text-palette-navy">Mathematical Verification:</span>
                    <p className="text-palette-navy/60 text-[11px]">Verifies subtotal + tax == total and item sums.</p>
                  </div>
                </div>

                <div className="flex items-start space-x-3 text-xs">
                  <div className="p-1 rounded bg-palette-teal-light text-palette-teal mt-0.5">
                    <Check className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-bold text-palette-navy">Audit Trail History:</span>
                    <p className="text-palette-navy/60 text-[11px]">Every human override is logged with user and timestamp.</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Ingested List with Delete and Inspect */}
            <div className="enterprise-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-palette-navy/70 uppercase tracking-wider">Recently Ingested</h4>
                <span className="text-[11px] text-palette-navy/50 font-medium">{documents.length} total</span>
              </div>
              <div className="divide-y divide-[#eeeeee]">
                {documents.slice(0, 5).map((doc) => (
                  <div
                    key={doc.id}
                    className="py-2.5 flex items-center justify-between group"
                  >
                    <div
                      onClick={() => handleSelectDoc(doc.id)}
                      className="flex items-center space-x-2.5 min-w-0 cursor-pointer flex-1"
                    >
                      <FileText className="w-4 h-4 text-palette-teal flex-shrink-0" />
                      <span className="text-xs font-medium text-palette-navy truncate group-hover:text-palette-teal">{doc.filename}</span>
                    </div>

                    <div className="flex items-center space-x-2 ml-2">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          doc.status === "COMPLETED"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : doc.status === "REVIEW_REQUIRED"
                            ? "bg-amber-50 text-amber-800 border border-amber-200"
                            : "bg-rose-50 text-rose-700 border border-rose-200"
                        }`}
                      >
                        {doc.status === "COMPLETED" ? "VALID" : doc.status === "REVIEW_REQUIRED" ? "FLAGGED" : doc.status}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteDoc(doc.id, doc.filename);
                        }}
                        className="text-palette-navy/30 hover:text-rose-600 transition-colors p-1"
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
        <div className="enterprise-card p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-palette-navy tracking-tight">Indexed Documents Repository</h2>
              <p className="text-xs text-palette-navy/70 mt-1">Review all financial documents stored in SQLite WAL database with extraction state.</p>
            </div>
            <div className="flex items-center space-x-3">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-white text-xs text-palette-navy font-semibold border border-palette-aqua rounded-lg px-3 py-2 outline-none focus:border-palette-teal"
              >
                <option value="">All Statuses ({documents.length})</option>
                <option value="COMPLETED">Completed / Valid ({completedCount})</option>
                <option value="REVIEW_REQUIRED">Review Required ({reviewRequiredCount})</option>
                <option value="FAILED">Failed</option>
              </select>

              <button
                onClick={() => setCurrentView("upload")}
                className="btn-teal flex items-center space-x-1.5 px-4 py-2 text-xs font-bold shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Upload New</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#d4dfe2]">
            <table className="w-full text-left text-xs">
              <thead className="bg-palette-navy text-white uppercase text-[11px] font-semibold tracking-wider">
                <tr>
                  <th className="py-3 px-4">Document</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Size</th>
                  <th className="py-3 px-4">Pages / Sheets</th>
                  <th className="py-3 px-4">Validation Status</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eeeeee] bg-white">
                {documents
                  .filter((d) => !statusFilter || d.status === statusFilter)
                  .map((doc, idx) => (
                    <tr
                      key={doc.id}
                      className={`hover:bg-palette-aqua-tint/40 transition-colors cursor-pointer group ${
                        idx % 2 === 1 ? "bg-palette-platinum/30" : "bg-white"
                      }`}
                      onClick={() => handleSelectDoc(doc.id)}
                    >
                      <td className="py-3.5 px-4 font-bold text-palette-navy flex items-center space-x-2.5">
                        <FileText className="w-4 h-4 text-palette-teal flex-shrink-0" />
                        <span className="truncate max-w-xs">{doc.filename}</span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-palette-navy/70 font-semibold">{doc.file_type}</td>
                      <td className="py-3.5 px-4 text-palette-navy/70">{(doc.file_size / 1024).toFixed(1)} KB</td>
                      <td className="py-3.5 px-4 text-palette-navy/70 font-medium">{doc.total_pages}</td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-bold ${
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
                      <td className="py-3.5 px-4 text-palette-navy/60">
                        {new Date(doc.created_at).toLocaleTimeString()}
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectDoc(doc.id);
                          }}
                          className="inline-flex items-center space-x-1 px-3 py-1 rounded-md text-palette-teal hover:bg-palette-teal-light font-bold"
                        >
                          <span>Inspect</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteDoc(doc.id, doc.filename);
                          }}
                          className="p-1 rounded-md text-palette-navy/30 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          title="Delete document"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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
            <div className="enterprise-card p-14 text-center space-y-4">
              <div className="w-14 h-14 rounded-xl bg-palette-teal-light text-palette-teal flex items-center justify-center mx-auto shadow-xs">
                <FileText className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-palette-navy">No Document Selected for Inspection</h3>
              <p className="text-xs text-palette-navy/70 max-w-sm mx-auto">
                Select a document from the repository or upload a new file to inspect its raw text, extracted fields, and validation rules.
              </p>
              <button
                onClick={() => setCurrentView("documents")}
                className="btn-teal px-6 py-2.5 text-xs font-bold shadow-sm"
              >
                Browse Repository
              </button>
            </div>
          ) : isLoadingDetail ? (
            <div className="enterprise-card p-16 text-center space-y-3">
              <RefreshCw className="w-7 h-7 text-palette-teal animate-spin mx-auto" />
              <p className="text-sm font-semibold text-palette-navy">Loading document metadata and extracted records...</p>
            </div>
          ) : docDetail ? (
            <div className="space-y-6">
              {/* Header with actions */}
              <div className="enterprise-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center space-x-3">
                  <div className="w-11 h-11 rounded-xl bg-palette-teal-light border border-palette-aqua flex items-center justify-center text-palette-teal">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-palette-navy">{docDetail.filename}</h3>
                    <p className="text-xs text-palette-navy/60">
                      ID: {docDetail.id} • {(docDetail.file_size / 1024).toFixed(1)} KB • {docDetail.total_pages} page(s)
                    </p>
                  </div>
                </div>

                <div className="flex items-center flex-wrap gap-2">
                  <button
                    onClick={handleExportJSON}
                    className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-white border border-[#d4dfe2] hover:bg-palette-platinum text-palette-navy transition-all"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export JSON</span>
                  </button>

                  <button
                    onClick={handleReprocess}
                    disabled={isReprocessing || Boolean(activeJobId)}
                    className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-bold badge-teal hover:bg-palette-teal hover:text-white transition-all disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isReprocessing ? "animate-spin" : ""}`} />
                    <span>Reprocess with AI</span>
                  </button>

                  <button
                    onClick={() => handleDeleteDoc(docDetail.id, docDetail.filename)}
                    className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 transition-all border border-rose-200"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              {/* 3-Column Inspection Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Column: Raw Text & OCR (4 cols) */}
                <div className="lg:col-span-4 enterprise-card p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-palette-navy uppercase tracking-wider flex items-center space-x-2">
                      <FileText className="w-4 h-4 text-palette-teal" />
                      <span>Raw Extracted Text</span>
                    </h3>
                    <span className="text-[11px] text-palette-navy/50 font-mono font-medium">
                      {docDetail.raw_text?.length || 0} chars
                    </span>
                  </div>

                  <div className="bg-palette-platinum/40 rounded-xl p-3.5 border border-[#d4dfe2] font-mono text-[11px] text-palette-navy h-[600px] overflow-y-auto whitespace-pre-wrap leading-relaxed select-text">
                    {docDetail.raw_text || "[No raw text extracted]"}
                  </div>
                </div>

                {/* Middle Column: Extracted Entities Form (5 cols) */}
                <div className="lg:col-span-5 enterprise-card p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#eeeeee] pb-3">
                    <div>
                      <h3 className="text-xs font-bold text-palette-navy uppercase tracking-wider flex items-center space-x-2">
                        <Edit3 className="w-4 h-4 text-palette-teal" />
                        <span>Extracted Financial Entities</span>
                      </h3>
                      <p className="text-[11px] text-palette-navy/60 mt-0.5">
                        Verify or edit values. All changes write to the audit trail.
                      </p>
                    </div>
                    <button
                      onClick={handleSaveCorrection}
                      disabled={isSavingCorrection}
                      className="btn-teal flex items-center space-x-1.5 px-4 py-2 text-xs font-bold disabled:opacity-50 shadow-sm"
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
                  <div className="grid grid-cols-2 gap-3.5 text-xs">
                    <div>
                      <label className="text-palette-navy/70 text-[11px] font-bold">Invoice Number</label>
                      <input
                        type="text"
                        value={editForm.invoice_number || ""}
                        onChange={(e) => setEditForm({ ...editForm, invoice_number: e.target.value })}
                        placeholder="e.g. INV-2026-001"
                        className="mt-1 w-full bg-white border border-[#d4dfe2] rounded-lg px-3 py-2 text-palette-navy font-mono font-semibold focus:border-palette-teal outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-palette-navy/70 text-[11px] font-bold">Invoice Date</label>
                      <input
                        type="text"
                        value={editForm.invoice_date || ""}
                        onChange={(e) => setEditForm({ ...editForm, invoice_date: e.target.value })}
                        placeholder="YYYY-MM-DD"
                        className="mt-1 w-full bg-white border border-[#d4dfe2] rounded-lg px-3 py-2 text-palette-navy font-mono font-semibold focus:border-palette-teal outline-none"
                      />
                    </div>

                    <div className="col-span-2">
                      <label className="text-palette-navy/70 text-[11px] font-bold">Supplier / Vendor Name</label>
                      <input
                        type="text"
                        value={editForm.supplier_name || ""}
                        onChange={(e) => setEditForm({ ...editForm, supplier_name: e.target.value })}
                        placeholder="e.g. Nexus Cloud Technologies"
                        className="mt-1 w-full bg-white border border-[#d4dfe2] rounded-lg px-3 py-2 text-palette-navy font-semibold focus:border-palette-teal outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-palette-navy/70 text-[11px] font-bold">Subtotal Amount</label>
                      <input
                        type="number"
                        step="0.01"
                        value={editForm.subtotal ?? ""}
                        onChange={(e) => setEditForm({ ...editForm, subtotal: parseFloat(e.target.value) || 0 })}
                        placeholder="0.00"
                        className="mt-1 w-full bg-white border border-[#d4dfe2] rounded-lg px-3 py-2 text-palette-navy font-mono font-semibold focus:border-palette-teal outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-palette-navy/70 text-[11px] font-bold">Tax Amount</label>
                      <input
                        type="number"
                        step="0.01"
                        value={editForm.tax_amount ?? ""}
                        onChange={(e) => setEditForm({ ...editForm, tax_amount: parseFloat(e.target.value) || 0 })}
                        placeholder="0.00"
                        className="mt-1 w-full bg-white border border-[#d4dfe2] rounded-lg px-3 py-2 text-palette-navy font-mono font-semibold focus:border-palette-teal outline-none"
                      />
                    </div>

                    <div className="col-span-2">
                      <label className="text-palette-navy/70 text-[11px] font-bold">Total Payable Amount</label>
                      <input
                        type="number"
                        step="0.01"
                        value={editForm.total_amount ?? ""}
                        onChange={(e) => setEditForm({ ...editForm, total_amount: parseFloat(e.target.value) || 0 })}
                        placeholder="0.00"
                        className="mt-1 w-full bg-palette-aqua-tint border border-palette-aqua rounded-lg px-3 py-2 text-palette-navy font-mono font-bold text-sm focus:border-palette-teal outline-none"
                      />
                    </div>
                  </div>

                  {/* Interactive Editable Line Items Table */}
                  <div className="pt-2">
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-xs font-bold text-palette-navy flex items-center space-x-1.5">
                        <TableIcon className="w-3.5 h-3.5 text-palette-teal" />
                        <span>Line Items ({editForm.line_items?.length || 0})</span>
                      </h4>
                      <button
                        type="button"
                        onClick={handleAddLineItem}
                        className="flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-bold bg-palette-teal-light text-palette-teal hover:bg-palette-teal hover:text-white transition-all"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Item</span>
                      </button>
                    </div>

                    <div className="max-h-56 overflow-y-auto rounded-lg border border-[#d4dfe2] bg-white">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-palette-navy text-white font-semibold sticky top-0">
                          <tr>
                            <th className="py-2 px-3">Description</th>
                            <th className="py-2 px-2 text-right">Qty</th>
                            <th className="py-2 px-2 text-right">Unit $</th>
                            <th className="py-2 px-2 text-right">Total $</th>
                            <th className="py-2 px-2 text-center w-8"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#eeeeee]">
                          {editForm.line_items && editForm.line_items.length > 0 ? (
                            editForm.line_items.map((item, idx) => (
                              <tr key={idx} className="hover:bg-palette-aqua-tint/30">
                                <td className="py-1.5 px-3">
                                  <input
                                    type="text"
                                    value={item.description}
                                    onChange={(e) => handleUpdateLineItem(idx, "description", e.target.value)}
                                    className="w-full bg-transparent border-b border-transparent focus:border-palette-teal outline-none font-medium text-palette-navy"
                                  />
                                </td>
                                <td className="py-1.5 px-2 text-right">
                                  <input
                                    type="number"
                                    value={item.quantity}
                                    onChange={(e) => handleUpdateLineItem(idx, "quantity", e.target.value)}
                                    className="w-14 text-right bg-transparent border-b border-transparent focus:border-palette-teal outline-none font-mono text-palette-navy/80"
                                  />
                                </td>
                                <td className="py-1.5 px-2 text-right">
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={item.unit_price}
                                    onChange={(e) => handleUpdateLineItem(idx, "unit_price", e.target.value)}
                                    className="w-20 text-right bg-transparent border-b border-transparent focus:border-palette-teal outline-none font-mono text-palette-navy/80"
                                  />
                                </td>
                                <td className="py-1.5 px-2 text-right font-mono font-bold text-emerald-700">
                                  ${Number(item.total_price || 0).toFixed(2)}
                                </td>
                                <td className="py-1.5 px-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveLineItem(idx)}
                                    className="text-palette-navy/30 hover:text-rose-600 transition-colors"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={5} className="py-4 text-center text-palette-navy/40">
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
                  <div className="enterprise-card p-5 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-palette-navy uppercase tracking-wider flex items-center space-x-2">
                        <ShieldAlert className="w-4 h-4 text-palette-teal" />
                        <span>Validation Gate</span>
                      </h3>
                      <span
                        className={`text-xs px-2.5 py-0.5 rounded font-bold ${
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
                          className={`p-2.5 rounded-lg border text-xs space-y-1 ${
                            rule.passed
                              ? "bg-emerald-50/60 border-emerald-200 text-emerald-950"
                              : "bg-rose-50/60 border-rose-200 text-rose-950"
                          }`}
                        >
                          <div className="flex items-center justify-between font-bold">
                            <span>{rule.rule_name}</span>
                            <span>{rule.passed ? "PASS" : "FAIL"}</span>
                          </div>
                          <p className="text-[11px] text-palette-navy/70 leading-snug">{rule.message}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Audit Trail Card */}
                  <div className="enterprise-card p-5 space-y-3">
                    <h4 className="text-xs font-bold text-palette-navy/70 uppercase tracking-wider flex items-center space-x-2">
                      <History className="w-3.5 h-3.5 text-palette-teal" />
                      <span>Audit Trail Log</span>
                    </h4>

                    <div className="max-h-56 overflow-y-auto divide-y divide-[#eeeeee] text-[11px]">
                      {docDetail.audit_logs && docDetail.audit_logs.length > 0 ? (
                        docDetail.audit_logs.map((log) => (
                          <div key={log.id} className="py-2 space-y-0.5">
                            <div className="flex items-center justify-between text-palette-navy/60">
                              <span className="font-mono font-bold text-palette-teal">{log.field_name}</span>
                              <span>{new Date(log.timestamp).toLocaleTimeString()}</span>
                            </div>
                            <div className="text-palette-navy break-words">
                              <span className="line-through text-rose-600 mr-2">{log.old_value || "null"}</span>
                              <span className="text-emerald-700 font-bold">{log.new_value}</span>
                            </div>
                            <div className="text-[10px] text-palette-navy/40">By: {log.performed_by}</div>
                          </div>
                        ))
                      ) : (
                        <p className="py-3 text-palette-navy/40 text-center">No manual edits recorded yet.</p>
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
        <div className="enterprise-card p-6 sm:p-8 space-y-6">
          <div className="max-w-2xl">
            <h2 className="text-lg font-bold text-palette-navy tracking-tight flex items-center space-x-2">
              <GitCompare className="w-5 h-5 text-palette-teal" />
              <span>Cross-Document Financial Reconciliation</span>
            </h2>
            <p className="text-xs text-palette-navy/70 mt-1">
              Select an Invoice and a Bank Statement / Ledger to verify cross-system matching of amounts, dates, and item charges.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-palette-aqua/70 bg-palette-aqua-tint/30 space-y-2">
              <label className="text-xs font-bold text-palette-navy uppercase tracking-wider block">Source Document A (e.g. Invoice PDF)</label>
              <select
                value={reconcileDocA}
                onChange={(e) => setReconcileDocA(e.target.value)}
                className="w-full bg-white border border-[#d4dfe2] rounded-lg px-3 py-2.5 text-xs font-semibold text-palette-navy outline-none focus:border-palette-teal"
              >
                <option value="">Choose Document A...</option>
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.filename} ({d.file_type}, {d.status})
                  </option>
                ))}
              </select>
            </div>

            <div className="p-4 rounded-xl border border-palette-aqua/70 bg-palette-aqua-tint/30 space-y-2">
              <label className="text-xs font-bold text-palette-navy uppercase tracking-wider block">Target Document B (e.g. Statement XLSX)</label>
              <select
                value={reconcileDocB}
                onChange={(e) => setReconcileDocB(e.target.value)}
                className="w-full bg-white border border-[#d4dfe2] rounded-lg px-3 py-2.5 text-xs font-semibold text-palette-navy outline-none focus:border-palette-teal"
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
              className="btn-teal flex items-center space-x-2 px-7 py-3 text-xs font-bold disabled:opacity-50 shadow-sm"
            >
              {isReconciling ? <RefreshCw className="w-4 h-4 animate-spin" /> : <GitCompare className="w-4 h-4" />}
              <span>Execute Cross-Reconciliation</span>
            </button>
          </div>

          {/* Reconciliation Output */}
          {reconcileResult && (
            <div className="pt-4 border-t border-[#d4dfe2] space-y-5">
              <div className="flex items-center justify-between p-4 rounded-xl bg-palette-aqua-tint border border-palette-aqua">
                <div className="space-y-0.5">
                  <span className="text-[11px] font-bold text-palette-navy/60 uppercase tracking-wider">Comparison Result</span>
                  <h3 className="text-sm font-extrabold text-palette-navy">
                    {reconcileResult.source_doc} <span className="text-palette-teal font-bold">vs</span> {reconcileResult.target_doc}
                  </h3>
                </div>
                <span
                  className={`text-xs px-3 py-1 rounded font-bold ${
                    reconcileResult.is_reconciled
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {reconcileResult.is_reconciled ? "RECONCILED" : "DISCREPANCY"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-lg bg-white border border-[#d4dfe2] space-y-1">
                  <span className="text-palette-navy/50 block font-bold uppercase text-[10px]">Match Score</span>
                  <span className="text-2xl font-black text-palette-teal font-mono">
                    {(Number(reconcileResult.match_score || 0) * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="p-3.5 rounded-lg bg-white border border-[#d4dfe2] space-y-1">
                  <span className="text-palette-navy/50 block font-bold uppercase text-[10px]">Reconciled Fields</span>
                  <span className="text-2xl font-black text-emerald-700 font-mono">
                    {Object.keys(reconcileResult.reconciled_fields || {}).length}
                  </span>
                </div>
                <div className="p-3.5 rounded-lg bg-white border border-[#d4dfe2] space-y-1">
                  <span className="text-palette-navy/50 block font-bold uppercase text-[10px]">Discrepancies Flagged</span>
                  <span className={`text-2xl font-black font-mono ${reconcileResult.discrepancies.length === 0 ? "text-emerald-700" : "text-amber-700"}`}>
                    {reconcileResult.discrepancies.length}
                  </span>
                </div>
              </div>

              {/* Discrepancies */}
              {reconcileResult.discrepancies.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-amber-800 uppercase tracking-wider flex items-center space-x-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    <span>Discrepancies Requiring Review:</span>
                  </h4>
                  <div className="space-y-2">
                    {reconcileResult.discrepancies.map((disc: string, i: number) => (
                      <div key={i} className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 text-xs font-medium">
                        {disc}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Matched Fields Table */}
              {Object.keys(reconcileResult.reconciled_fields || {}).length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-palette-navy/70 uppercase tracking-wider">Matched Fields:</h4>
                  <div className="overflow-x-auto rounded-lg border border-[#d4dfe2] bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-palette-navy text-white font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Field</th>
                          <th className="py-2.5 px-3">Reconciled Value</th>
                          <th className="py-2.5 px-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#eeeeee]">
                        {Object.entries(reconcileResult.reconciled_fields || {}).map(([key, val]) => (
                          <tr key={key}>
                            <td className="py-2.5 px-3 font-mono font-bold text-palette-teal">{key}</td>
                            <td className="py-2.5 px-3 text-palette-navy font-medium">{String(val)}</td>
                            <td className="py-2.5 px-3 text-right">
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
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
        <div className="enterprise-card p-6 sm:p-8 space-y-6">
          <div className="max-w-2xl">
            <h2 className="text-lg font-bold text-palette-navy tracking-tight flex items-center space-x-2">
              <Search className="w-5 h-5 text-palette-teal" />
              <span>Hybrid Semantic & Keyword Search</span>
            </h2>
            <p className="text-xs text-palette-navy/70 mt-1">
              Search across structured entity extractions and full raw text using SQL filtering combined with vector semantic similarity.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 absolute left-3.5 top-3 text-palette-navy/40" />
              <input
                type="text"
                placeholder="Search vendor, invoice #, line items, or natural query ('find hosting server bills')..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleExecuteSearch()}
                className="w-full bg-white border border-palette-aqua rounded-lg pl-10 pr-4 py-2.5 text-xs sm:text-sm text-palette-navy placeholder-palette-navy/40 focus:border-palette-teal outline-none font-medium"
              />
            </div>

            <select
              value={searchStatusFilter}
              onChange={(e) => setSearchStatusFilter(e.target.value)}
              className="bg-white text-xs text-palette-navy font-semibold border border-palette-aqua rounded-lg px-3 py-2.5 outline-none focus:border-palette-teal"
            >
              <option value="">All Statuses</option>
              <option value="COMPLETED">Completed</option>
              <option value="REVIEW_REQUIRED">Review Required</option>
              <option value="FAILED">Failed</option>
            </select>

            <button
              onClick={handleExecuteSearch}
              disabled={isSearching}
              className="w-full sm:w-auto btn-teal flex items-center justify-center space-x-2 px-6 py-2.5 text-xs font-bold disabled:opacity-50 shadow-sm"
            >
              {isSearching ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>Search Repository</span>
            </button>
          </div>

          {/* Results list */}
          <div className="pt-2 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-palette-navy/70 uppercase tracking-wider">
                Search Results ({searchResults.length})
              </h4>
              {searchResults.length > 0 && (
                <button
                  onClick={() => setSearchResults([])}
                  className="text-xs text-palette-teal hover:underline"
                >
                  Clear Results
                </button>
              )}
            </div>

            {searchResults.length === 0 ? (
              <p className="text-xs text-palette-navy/40 text-center py-8">
                {searchQuery ? "No documents matched your search query." : "Type a query above to search structured fields or raw text."}
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {searchResults.map((res) => (
                  <div
                    key={res.id}
                    onClick={() => handleSelectDoc(res.id)}
                    className="enterprise-card-interactive p-5 cursor-pointer space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-palette-navy truncate max-w-xs">{res.filename}</span>
                      <span className="badge-teal px-2 py-0.5 rounded text-[10px] font-mono font-bold">
                        Match: {(Number(res.search_score || 0) * 100).toFixed(1)}%
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-xs text-palette-navy/70">
                      <div>
                        <span className="text-[10px] text-palette-navy/40 font-semibold block uppercase">Vendor</span>
                        <span className="text-palette-navy font-bold truncate block">{res.supplier_name || "—"}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-palette-navy/40 font-semibold block uppercase">Invoice #</span>
                        <span className="text-palette-navy font-mono font-bold block">{res.invoice_number || "—"}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-palette-navy/40 font-semibold block uppercase">Date</span>
                        <span className="text-palette-navy block">{res.invoice_date || "—"}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-palette-navy/40 font-semibold block uppercase">Total</span>
                        <span className="text-emerald-700 font-extrabold text-sm block">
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
