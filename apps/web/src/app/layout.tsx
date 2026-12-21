import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { RYVV_BRAND } from "@ryvv/ui-tokens";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-display",
  display: "swap"
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
  display: "swap"
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-mono",
  display: "swap"
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ryvv.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${RYVV_BRAND.name} — ${RYVV_BRAND.tagline} | Ride-Hailing in Lagos & Abuja`,
    template: `%s | ${RYVV_BRAND.name}`
  },
  description:
    "Safer rides across Lagos and Abuja with verified drivers, transparent pricing, 4-digit pickup PINs, live WhatsApp trip sharing, and instant-refund RYVV Wallet.",
  keywords: [
    "RYVV",
    "ride hailing Lagos",
    "ride hailing Abuja",
    "book a ride Nigeria",
    "safe taxi Lagos",
    "fair fare rides Nigeria"
  ],
  openGraph: {
    type: "website",
    locale: "en_NG",
    url: SITE_URL,
    siteName: RYVV_BRAND.name,
    title: `${RYVV_BRAND.name} — ${RYVV_BRAND.heroHeadline}`,
    description: `${RYVV_BRAND.tagline}. ${RYVV_BRAND.positioning}`,
    images: [{ url: "/ryvv-logo.png", width: 1024, height: 1024, alt: "RYVV Logo" }]
  },
  twitter: {
    card: "summary_large_image",
    title: `${RYVV_BRAND.name} — ${RYVV_BRAND.tagline}`,
    description: `${RYVV_BRAND.heroHeadline} ${RYVV_BRAND.heroSubline}`,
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
      name: RYVV_BRAND.name,
      url: SITE_URL,
      logo: `${SITE_URL}/ryvv-logo.png`,
      slogan: RYVV_BRAND.tagline,
      areaServed: ["Lagos, Nigeria", "Abuja, Nigeria"]
    },
    {
      "@type": "MobileApplication",
      name: "RYVV Ride",
      operatingSystem: "iOS, Android",
      applicationCategory: "TravelApplication",
      offers: { "@type": "Offer", price: "0", priceCurrency: "NGN" }
    }
  ]
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <head>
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
