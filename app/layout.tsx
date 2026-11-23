import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Extract me — Enterprise Financial Document Processing",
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
      <body suppressHydrationWarning className="min-h-screen bg-palette-platinum text-palette-navy antialiased selection:bg-palette-teal-light selection:text-palette-teal">
        {/* Top Navbar with Oceanic Navy Header - Increased Height */}
        <header suppressHydrationWarning className="sticky top-0 z-40 bg-palette-navy border-b border-palette-teal/30 shadow-md">
          <nav suppressHydrationWarning className="max-w-7xl mx-auto px-6 md:px-8 h-24 flex items-center justify-between">
            {/* Logo & Brand */}
            <div suppressHydrationWarning className="flex items-center space-x-4">
              <span className="h-12 w-12 rounded-xl bg-palette-teal flex items-center justify-center font-bold text-white shadow-sm">
                <span className="text-lg font-black tracking-tight">EM</span>
              </span>
              <div>
                <div className="flex items-center space-x-2.5">
                  <span className="text-xl font-bold tracking-tight text-white">Extract me</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-palette-teal/20 text-palette-aqua border border-palette-teal/40">
                    Enterprise
                  </span>
                </div>
                <p className="text-xs text-palette-aqua/80 font-normal mt-0.5">Deterministic Document Intelligence & Cross-Verification</p>
              </div>
            </div>

            {/* Quick Actions & Status Badge */}
            <div suppressHydrationWarning className="flex items-center space-x-3.5">
              <div className="hidden sm:flex items-center space-x-2.5 px-3.5 py-2 rounded-xl bg-palette-navy-light border border-palette-teal/30 text-xs font-medium text-palette-aqua">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>FastAPI Service (Port 8000)</span>
              </div>
              <div className="hidden md:flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-palette-navy-light border border-palette-teal/30 text-xs font-medium text-palette-aqua">
                <span>Model: Qwen 2.5 3B (Greedy 0.0000)</span>
              </div>
            </div>
          </nav>
        </header>

        {/* Main Content Area */}
        <main suppressHydrationWarning className="max-w-7xl mx-auto px-6 py-6 md:py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
