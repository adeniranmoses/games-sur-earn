import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import AuthProvider from "@/components/AuthProvider";
import { OfflineBanner } from "@/components/OfflineBanner";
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

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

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
  verification:
    process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ||
    process.env.NEXT_PUBLIC_MONETAG_VERIFICATION
      ? {
          google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
          other: process.env.NEXT_PUBLIC_MONETAG_VERIFICATION
            ? { monetag: process.env.NEXT_PUBLIC_MONETAG_VERIFICATION }
            : undefined,
        }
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

  const adsenseClientId = process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID?.trim();
  const isAdsenseTestMode =
    process.env.NEXT_PUBLIC_ADSENSE_TEST_MODE === "true" ||
    (process.env.NEXT_PUBLIC_ADSENSE_TEST_MODE !== "false" &&
      process.env.NODE_ENV !== "production");
  const adsterraScriptUrl = process.env.NEXT_PUBLIC_ADSTERRA_SCRIPT_URL?.trim();

  return (
    <html
      lang="en"
      className={`${inter.variable} h-full antialiased`}
    >
      <body
        className="min-h-full flex flex-col bg-[#F5F7FA] text-[#102A43] antialiased overflow-x-hidden"
        suppressHydrationWarning
      >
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
        {adsenseClientId && (
          <>
            <Script
              async
              data-ad-client={adsenseClientId}
              data-ad-frequency-hint="30s"
              data-ad-break-test={isAdsenseTestMode ? "on" : undefined}
              src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(adsenseClientId)}`}
              crossOrigin="anonymous"
              strategy="afterInteractive"
            />
            <Script id="adsense-h5-init" strategy="afterInteractive">
              {`window.adsbygoogle = window.adsbygoogle || [];
window.adBreak = window.adBreak || function(o) { window.adsbygoogle.push(o); };
window.adConfig = window.adConfig || function(o) { window.adsbygoogle.push(o); };
window.adConfig({ preloadAdBreaks: "on", sound: "on" });`}
            </Script>
          </>
        )}

        {/* Adsterra Social Bar / Native Script Tag (only when explicit script URL is provided) */}
        {adsterraScriptUrl && (
          <Script
            src={adsterraScriptUrl}
            strategy="lazyOnload"
          />
        )}

        <AuthProvider>
          <OfflineBanner />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
