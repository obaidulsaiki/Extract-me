import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Extract me", template: "%s | Extract me" },
  description: "Reads invoices, receipts and ledgers, checks the numbers and reconciles them.",
  icons: "/logo.svg",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
