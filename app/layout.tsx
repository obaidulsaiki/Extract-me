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
              <div className="h-12 w-12 rounded-xl overflow-hidden shadow-md shadow-palette-teal/20 flex-shrink-0">
                <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
                  <defs>
                    <linearGradient id="navBgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#0d324d" />
                      <stop offset="100%" stopColor="#071b2b" />
                    </linearGradient>
                    <linearGradient id="navTealGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#22d3ee" />
                      <stop offset="50%" stopColor="#167d8d" />
                      <stop offset="100%" stopColor="#0e4b55" />
                    </linearGradient>
                    <linearGradient id="navFoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#b9e4e8" />
                      <stop offset="100%" stopColor="#167d8d" />
                    </linearGradient>
                    <linearGradient id="navBeamGrad" x1="0%" y1="50%" x2="100%" y2="50%">
                      <stop offset="0%" stopColor="#22d3ee" stopOpacity="0" />
                      <stop offset="50%" stopColor="#22d3ee" stopOpacity="0.9" />
                      <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <rect width="64" height="64" rx="14" fill="url(#navBgGrad)" stroke="#167d8d" strokeWidth="1.5" />
                  <path d="M18 13C16.8954 13 16 13.8954 16 15V49C16 50.1046 16.8954 51 18 51H46C47.1046 51 48 50.1046 48 49V23L38 13H18Z" fill="url(#navTealGrad)" fillOpacity="0.2" stroke="url(#navTealGrad)" strokeWidth="2" strokeLinejoin="round" />
                  <path d="M38 13V21C38 22.1046 38.8954 23 40 23H48" stroke="url(#navFoldGrad)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M22 25H31" stroke="#b9e4e8" strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M22 32H28" stroke="#b9e4e8" strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M22 39H31" stroke="#b9e4e8" strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M22 25V39" stroke="#b9e4e8" strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M35 39V28L40 33L45 28V39" stroke="#22d3ee" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  <line x1="12" y1="32" x2="52" y2="32" stroke="url(#navBeamGrad)" strokeWidth="1.5" />
                  <circle cx="32" cy="32" r="2" fill="#ffffff" />
                </svg>
              </div>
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
