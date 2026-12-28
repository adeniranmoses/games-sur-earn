import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Scale } from "lucide-react";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "Terms and conditions for earning and redeeming rewards on GamesSurEarn.",
  alternates: {
    canonical: "/terms",
  },
};

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#102A43] flex flex-col justify-between selection:bg-[#EAF3FF] selection:text-[#1769D2]">
      {/* Header */}
      <header className="border-b border-[#E2E8F0] bg-white/95 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-2 text-xs font-bold text-[#64748B] hover:text-[#102A43] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <span className="text-xs font-bold text-[#64748B] uppercase tracking-wider">Legal Document</span>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-4xl mx-auto px-6 py-14 flex flex-col gap-10">
        <div className="flex flex-col gap-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EAF3FF] text-[#1769D2] border border-[#BFDBFE] text-xs font-semibold w-fit">
            <Scale className="w-3.5 h-3.5" />
            <span>Effective Date: January 1, 2026</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold text-[#102A43] tracking-tight">Terms of Service</h1>
          <p className="text-sm text-[#64748B] leading-relaxed">
            Please read these Terms of Service carefully before creating an account or using GamesSurEarn.
            By registering, accessing, or earning rewards on the platform, you agree to be bound by these terms.
          </p>
        </div>

        <div className="flex flex-col gap-6 text-xs sm:text-sm text-[#334E68] leading-relaxed">
          {/* Section 1 */}
          <section className="p-6 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex flex-col gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#102A43] flex items-center gap-2">
              <span className="text-[#1769D2] font-mono">1.</span> Eligibility &amp; Account Creation
            </h2>
            <p>
              You must be at least 13 years of age (or 16 years of age in the European Economic Area) to register.
              By creating an account, you represent that all information you submit is accurate, truthful, and up-to-date.
            </p>
            <p>
              <strong className="text-[#102A43]">Strict Limit: Exactly One (1) Account Per Individual.</strong> Creating multiple accounts,
              farming accounts, or managing multiple accounts on behalf of others is strictly forbidden.
              Duplicate accounts will be permanently banned, and accrued balances will be forfeited.
            </p>
          </section>

          {/* Section 2 */}
          <section className="p-6 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex flex-col gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#102A43] flex items-center gap-2">
              <span className="text-[#1769D2] font-mono">2.</span> Anti-Fraud, VPN, &amp; Proxy Prohibitions
            </h2>
            <p>
              To protect our advertisers and survey research partners, the following activities are strictly prohibited:
            </p>
            <ul className="list-disc list-inside space-y-1.5 text-[#64748B] pl-2">
              <li>Connecting via VPNs, Tor, residential proxies, datacenter proxies, or IP obfuscation tools.</li>
              <li>Automated bots, scripts, clickers, or emulators pretending to be physical devices.</li>
              <li>Providing false demographic information to qualify for market research surveys.</li>
              <li>Tampering with client-side code, cookies, or attempting to spoof postback callbacks.</li>
            </ul>
            <p className="text-amber-700 font-semibold text-xs pt-1">
              ⚠️ Violations trigger automated security flags, risk score escalation, and account suspension without prior notice.
            </p>
          </section>

          {/* Section 3 */}
          <section className="p-6 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex flex-col gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#102A43] flex items-center gap-2">
              <span className="text-[#1769D2] font-mono">3.</span> Reward Accounting &amp; Coin Value
            </h2>
            <p>
              GamesSurEarn operates an internal accounting coin system where:
            </p>
            <div className="p-3 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] font-mono font-bold text-emerald-700 text-center text-sm">
              1,000 Coins = $1.00 USD
            </div>
            <p>
              Coins do not constitute legal tender or property outside the platform. Coins hold no cash value until an
              eligible user successfully submits and completes a verified redemption request according to these terms.
            </p>
          </section>

          {/* Section 4 */}
          <section className="p-6 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex flex-col gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#102A43] flex items-center gap-2">
              <span className="text-[#1769D2] font-mono">4.</span> Offer Completions &amp; Provider Reversals
            </h2>
            <p>
              Offers, surveys, and app trials are supplied by independent third-party networks (e.g. BitLabs, CPX Research, Torox).
              Crediting occurs only upon receipt of an authenticated postback signature from the network.
            </p>
            <p>
              <strong className="text-[#102A43]">Chargebacks &amp; Reversals:</strong> If an offer provider invalidates a completion due to
              uninstallation, fraud, or chargeback, GamesSurEarn reserves the right to deduct the corresponding coin value
              from the user&apos;s ledger.
            </p>
          </section>

          {/* Section 5 */}
          <section className="p-6 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex flex-col gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#102A43] flex items-center gap-2">
              <span className="text-[#1769D2] font-mono">5.</span> Redemptions &amp; Payout Terms
            </h2>
            <p>
              Users may redeem eligible available coins for digital gift cards or cryptocurrency.
              Each redemption is subjected to automated risk scoring and administrative fraud audit.
            </p>
            <p>
              You are solely responsible for providing an accurate destination email or crypto wallet address.
              Transactions dispatched to incorrect recipient addresses provided by the user cannot be cancelled or refunded.
            </p>
          </section>

          {/* Section 6 */}
          <section className="p-6 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex flex-col gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#102A43] flex items-center gap-2">
              <span className="text-[#1769D2] font-mono">6.</span> Governing Law
            </h2>
            <p>
              These Terms of Service are governed by and construed in accordance with the laws of the Federal Republic of Nigeria,
              without regard to its conflict of law provisions.
            </p>
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E2E8F0] bg-white py-8 px-6 text-center text-xs text-[#64748B]">
        &copy; {new Date().getFullYear()} GamesSurEarn. All rights reserved. | <Link href="/privacy" className="text-[#1769D2] font-semibold hover:underline">Privacy Policy</Link>
      </footer>
    </div>
  );
}
