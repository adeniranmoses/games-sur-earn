import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import AuthProvider from "@/components/AuthProvider";

// Inter is widely cached by Next.js and has excellent fallbacks.
const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "GamesSurEarn – Play Games, Watch Ads & Earn Rewards",
  description:
    "Earn rewards by playing games, watching short video ads, completing surveys, and winning community raffles. Instant withdrawals to Gift Cards & Crypto.",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#F5F7FA] text-[#102A43] antialiased">
        {/* Monetag Rewarded Interstitial Tag */}
        {process.env.NEXT_PUBLIC_MONETAG_ZONE_ID && (
          <Script
            src="https://alwingulla.com/88/tag.min.js"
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

        {/* Adsterra Native Script Tag */}
        {process.env.NEXT_PUBLIC_ADSTERRA_KEY && (
          <Script
            src={`https://pl${process.env.NEXT_PUBLIC_ADSTERRA_KEY}.profitablecpmrate.com/script.js`}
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
