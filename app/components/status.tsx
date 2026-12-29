import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import type { Status } from "../lib/types";

const LOOK = {
  COMPLETED: { label: "Checked", icon: CheckCircle2, color: "text-emerald-700" },
  REVIEW_REQUIRED: { label: "Needs review", icon: AlertTriangle, color: "text-amber-700" },
  FAILED: { label: "Failed", icon: XCircle, color: "text-rose-700" },
  PROCESSING: { label: "Reading", icon: Loader2, color: "text-palette-teal" },
  QUEUED: { label: "Waiting", icon: Loader2, color: "text-palette-muted" },
} as const;

export const isBusy = (status: Status) => status === "QUEUED" || status === "PROCESSING";

export function StatusLabel({ status }: { status: Status }) {
  const { label, icon: Icon, color } = LOOK[status];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap font-medium ${color}`}>
      <Icon className={`h-4 w-4 ${status === "PROCESSING" ? "animate-spin" : ""}`} aria-hidden />
      {label}
    </span>
  );
}
