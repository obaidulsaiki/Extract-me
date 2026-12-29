import type { NextConfig } from "next";

const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const nextConfig: NextConfig = {
  // The Docker image uses the self-contained build; `npm start` uses the normal one
  output: process.env.BUILD_STANDALONE ? "standalone" : undefined,
  poweredByHeader: false,
  async headers() {
    const common = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Referrer-Policy", value: "same-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ];
    const rules = [{ source: "/:path*", headers: common }];
    // Development tools need eval. API answers are left out because a policy there can block the PDF viewer.
    if (process.env.NODE_ENV === "production") {
      rules.push({ source: "/((?!api/).*)", headers: [{ key: "Content-Security-Policy", value: csp }] });
    }
    return rules;
  },
};

export default nextConfig;
