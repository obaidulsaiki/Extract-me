import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DocIntelligence — Modern Financial Document Processing",
  description: "AI-Powered document intake, optical parsing, structured entity extraction, and automated cross-verification.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var observer = new MutationObserver(function(mutations) {
                    for (var i = 0; i < mutations.length; i++) {
                      var m = mutations[i];
                      if (m.type === 'attributes' && m.attributeName === 'bis_skin_checked') {
                        m.target.removeAttribute('bis_skin_checked');
                      }
                    }
                  });
                  observer.observe(document.documentElement, {
                    attributes: true,
                    subtree: true,
                    attributeFilter: ['bis_skin_checked']
                  });
                } catch(e) {}
              })();
            `,
          }}
        />
      </head>
      <body suppressHydrationWarning className="min-h-screen bg-slate-50/70 text-slate-900 antialiased selection:bg-blue-100 selection:text-blue-900">
        {/* Top Navbar in Vacasky Clean Modern Style */}
        <header suppressHydrationWarning className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
          <nav suppressHydrationWarning className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
            {/* Logo & Brand */}
            <section suppressHydrationWarning className="flex items-center space-x-3.5">
              <span className="h-10 w-10 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center font-bold text-white shadow-md shadow-blue-500/25">
                <span className="text-base font-black tracking-tight">DI</span>
              </span>
              <section>
                <section className="flex items-center space-x-2">
                  <span className="text-lg font-bold tracking-tight text-slate-900">DocIntelligence</span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-600 border border-blue-200/60">
                    Enterprise
                  </span>
                </section>
                <p className="text-xs text-slate-500 font-normal">Next-Gen Document AI & Financial Extraction</p>
              </section>
            </section>

            {/* Quick Actions & Status Badge */}
            <section suppressHydrationWarning className="flex items-center space-x-4">
              <section className="hidden sm:flex items-center space-x-2 px-3 py-1.5 rounded-full bg-slate-100/80 border border-slate-200/80 text-xs font-medium text-slate-600">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>FastAPI Microservice (Port 8000)</span>
              </section>
              <section className="hidden md:flex items-center space-x-2 px-3 py-1.5 rounded-full bg-blue-50/80 border border-blue-200/60 text-xs font-semibold text-blue-700">
                <span>Model: Qwen 2.5 3B (Tuned)</span>
              </section>
            </section>
          </nav>
        </header>

        {/* Main Content Area */}
        <main suppressHydrationWarning className="max-w-7xl mx-auto px-6 py-8 md:py-10">
          {children}
        </main>
      </body>
    </html>
  );
}
