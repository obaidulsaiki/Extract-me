"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { FileText, GitCompare, LogOut } from "lucide-react";
import { api } from "../lib/api";
import { ToastProvider } from "./toast";

interface Readiness {
  ai_model: { name: string; available: boolean };
  ocr_engine: string | null;
  jobs_waiting: number;
}

const NAV = [
  { href: "/", label: "Documents", icon: FileText, active: (path: string) => path === "/" || path.startsWith("/documents") },
  { href: "/reconcile", label: "Reconcile", icon: GitCompare, active: (path: string) => path.startsWith("/reconcile") },
];

function ServiceStatus() {
  const [state, setState] = useState<Readiness | "down" | null>(null);

  useEffect(() => {
    const check = () => api<Readiness>("ready").then(setState, () => setState("down"));
    check();
    const timer = setInterval(check, 30_000);
    return () => clearInterval(timer);
  }, []);

  if (!state) return null;
  const rows =
    state === "down"
      ? [{ ok: false, label: "Processing service", value: "Offline" }]
      : [
          { ok: state.ai_model.available, label: "AI model", value: state.ai_model.available ? state.ai_model.name : "Offline" },
          { ok: state.ocr_engine === "tesseract", label: "Scan reader", value: { tesseract: "Tesseract", windows: "Windows (basic)" }[state.ocr_engine ?? ""] ?? "Not installed" },
        ];
  return (
    <dl className="space-y-2 text-xs" aria-live="polite">
      {rows.map((row) => (
        <div key={row.label}>
          <dt className="text-palette-aqua/70">{row.label}</dt>
          <dd className="flex items-center gap-2 text-white">
            <span aria-hidden className={`h-2 w-2 rounded-full ${row.ok ? "bg-emerald-400" : "bg-amber-400"}`} />
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Shell({ user, canSignOut, children }: { user: string; canSignOut: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const signOut = async () => {
    await fetch("/api/logout", { method: "POST" });
    window.location.assign("/login");
  };

  return (
    <ToastProvider>
      <div className="lg:flex">
        <aside className="flex items-center gap-6 bg-palette-navy px-4 py-3 text-white lg:sticky lg:top-0 lg:h-screen lg:w-56 lg:shrink-0 lg:flex-col lg:items-stretch lg:px-4 lg:py-6">
          <Link href="/" className="flex items-center gap-3 font-semibold">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="" className="h-8 w-8" />
            <span className="hidden text-base sm:inline">Extract me</span>
          </Link>
          <nav className="flex gap-1 lg:mt-2 lg:flex-col" aria-label="Main">
            {NAV.map(({ href, label, icon: Icon, active }) => (
              <Link
                key={href}
                href={href}
                aria-current={active(path) ? "page" : undefined}
                className={`flex h-9 items-center gap-3 rounded-md px-3 ${active(path) ? "bg-palette-teal text-white" : "text-palette-aqua hover:bg-palette-navy-light"}`}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-4 lg:ml-0 lg:mt-auto lg:flex-col lg:items-stretch">
            <div className="hidden lg:block"><ServiceStatus /></div>
            {canSignOut && (
              <button onClick={signOut} title={`Signed in as ${user}`} className="flex h-9 items-center gap-2 rounded-md text-palette-aqua hover:text-white lg:border-t lg:border-palette-navy-light lg:pt-3">
                <LogOut className="h-4 w-4" aria-hidden />
                <span className="hidden truncate sm:inline">Sign out {user}</span>
                <span className="sr-only sm:hidden">Sign out</span>
              </button>
            )}
          </div>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </ToastProvider>
  );
}
