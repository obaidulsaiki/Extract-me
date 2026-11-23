import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI-Powered Document Intelligence System",
  description: "End-to-end ingestion, OCR, structured extraction, cross-validation, and hybrid search.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">
        <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur px-6 py-4 sticky top-0 z-50 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="h-8 w-8 rounded-lg bg-indigo-600 flex items-center justify-center font-bold text-white shadow-md shadow-indigo-500/20">
              AI
            </div>
            <div>
              <h1 className="text-base font-semibold text-white tracking-tight">DocIntelligence Enterprise</h1>
              <p className="text-xs text-slate-400">Financial Ingestion, OCR & Validation Engine</p>
            </div>
          </div>
          <div className="flex items-center space-x-4">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 mr-1.5 bg-emerald-400 rounded-full animate-pulse"></span>
              FastAPI Engine Online
            </span>
          </div>
        </header>
        <main className="max-w-7xl mx-auto p-6 md:p-8">
          {children}
        </main>
      </body>
    </html>
  );
}
