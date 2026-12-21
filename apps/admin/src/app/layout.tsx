import type { Metadata } from "next";
import { RYVV_BRAND } from "@ryvv/ui-tokens";
import "./globals.css";

export const metadata: Metadata = {
  title: `${RYVV_BRAND.name} Command — Operations & Compliance Portal`,
  description: "Internal operations, KYC review, zone pricing control, and ledger reconciliation.",
  robots: { index: false, follow: false }
};

const THEME_INIT_SCRIPT = `
(function(){
  try {
    var stored = localStorage.getItem('ryvv-admin-theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (stored === 'dark' || (!stored && prefersDark)) {
      document.documentElement.classList.add('dark');
    }
  } catch(e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap"
          rel="stylesheet"
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}
