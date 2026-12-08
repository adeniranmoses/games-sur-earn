import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import AuthProvider from "@/components/AuthProvider";
import { getSiteUrl } from "@/lib/site-url";

// Inter is widely cached by Next.js and has excellent fallbacks.
const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const siteUrl = getSiteUrl();
const siteTitle = "GamesSurEarn – Play Games, Watch Ads & Earn Rewards";
const siteDescription =
  "Earn rewards by playing arcade games, watching short video ads, completing partner surveys, and winning community raffles. Redeem for Gift Cards & Crypto.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: siteTitle,
    template: "%s | GamesSurEarn",
  },
  description: siteDescription,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "GamesSurEarn",
    title: siteTitle,
    description: siteDescription,
    images: [
      {
        url: "/icon.svg",
        alt: "GamesSurEarn",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: siteTitle,
    description: siteDescription,
  },
  verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }
    : undefined,
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "GamesSurEarn",
      url: siteUrl,
      logo: `${siteUrl}/icon.svg`,
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "GamesSurEarn",
      url: siteUrl,
      description: siteDescription,
    },
  ];

  return (
    <html
      lang="en"
      className={`${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#F5F7FA] text-[#102A43] antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        {/* Monetag Rewarded Interstitial Tag */}
        {process.env.NEXT_PUBLIC_MONETAG_ZONE_ID && (
          <Script
            src={
              process.env.NEXT_PUBLIC_MONETAG_SCRIPT_URL ||
              "https://alwingulla.com/88/tag.min.js"
            }
            data-zone={process.env.NEXT_PUBLIC_MONETAG_ZONE_ID}
            strategy="afterInteractive"
          />
        )}

        {/* Google AdSense for Games / H5 Ads SDK */}
        {process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID && (
          <Script
            async
            data-ad-client={process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID}
            data-ad-frequency-hint="30s"
            data-ad-break-test="on"
            src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"
            strategy="afterInteractive"
          />
        )}

        {/* Adsterra Social Bar / Native Script Tag */}
        {(process.env.NEXT_PUBLIC_ADSTERRA_SCRIPT_URL ||
          process.env.NEXT_PUBLIC_ADSTERRA_KEY) && (
          <Script
            src={
              process.env.NEXT_PUBLIC_ADSTERRA_SCRIPT_URL ||
              `https://pl${process.env.NEXT_PUBLIC_ADSTERRA_KEY}.profitablecpmrate.com/script.js`
            }
            strategy="lazyOnload"
          />
        )}

        <AuthProvider>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
