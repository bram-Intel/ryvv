import type { Metadata, Viewport } from "next";
import { RYVV_BRAND } from "@ryvv/ui-tokens";
import "./globals.css";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ryvv.net";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${RYVV_BRAND.name} — ${RYVV_BRAND.tagline} | Ride-Hailing Launching in Lagos`,
    template: `%s | ${RYVV_BRAND.name}`
  },
  description:
    "Modern ride-hailing launching first in Lagos, with Abuja planned. Transparent fare options, 4-digit pickup PINs, live trip sharing, and driver-first technology by RYVV Technologies Limited.",
  keywords: [
    "RYVV",
    "RYVV Technologies Limited",
    "ride hailing Lagos",
    "book a ride Lagos",
    "safe rides Nigeria",
    "fair fare rides Nigeria"
  ],
  openGraph: {
    type: "website",
    locale: "en_NG",
    url: SITE_URL,
    siteName: RYVV_BRAND.name,
    title: `${RYVV_BRAND.name} — ${RYVV_BRAND.heroHeadline}`,
    description: `${RYVV_BRAND.tagline}. Launching first in Lagos with transparent fares and built-in safety workflows.`,
    images: [{ url: "/ryvv-logo.png", width: 1024, height: 1024, alt: "RYVV Logo" }]
  },
  twitter: {
    card: "summary_large_image",
    title: `${RYVV_BRAND.name} — ${RYVV_BRAND.tagline}`,
    description: "Ride-hailing launching first in Lagos (Abuja planned). Register for early access.",
    images: ["/ryvv-logo.png"]
  },
  robots: {
    index: true,
    follow: true
  }
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
    { media: "(prefers-color-scheme: dark)", color: "#040814" }
  ],
  width: "device-width",
  initialScale: 1
};

const THEME_INIT_SCRIPT = `
(function(){
  try {
    var stored = localStorage.getItem('ryvv-theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (stored === 'dark' || (!stored && prefersDark)) {
      document.documentElement.classList.add('dark');
    }
  } catch(e) {}
})();
`;

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: "RYVV Technologies Limited",
      alternateName: RYVV_BRAND.name,
      url: SITE_URL,
      logo: `${SITE_URL}/ryvv-logo.png`,
      slogan: RYVV_BRAND.tagline,
      areaServed: ["Lagos, Nigeria"]
    },
    {
      "@type": "MobileApplication",
      name: "RYVV",
      operatingSystem: "iOS, Android",
      applicationCategory: "TravelApplication",
      offers: { "@type": "Offer", price: "0", priceCurrency: "NGN" }
    }
  ]
};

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
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
        />
      </head>
      <body className="min-h-screen font-sans antialiased selection:bg-brand-primary/20">
        {children}
      </body>
    </html>
  );
}
