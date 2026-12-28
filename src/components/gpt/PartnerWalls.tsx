"use client";

import { useState, useEffect } from "react";
import { Star, Zap, ExternalLink, ShieldCheck, X, Loader2, Lock } from "lucide-react";
import { PartnerCardData } from "@/types/gpt";

interface PartnerConfig extends PartnerCardData {
  urlEndpoint: string;
  badgeText: string;
  subtitle: string;
  footerNote: string;
  initials: string;
  iconBg: string;
}

const PARTNER_WALLS: PartnerConfig[] = [
  {
    id: "bitlabs",
    name: "BitLabs",
    initials: "Bi",
    iconBg: "from-indigo-500/30 to-purple-500/30 border-indigo-500/30 text-indigo-300",
    type: "SURVEY",
    rating: 4.8,
    tag: "Pending Approval",
    bonusPercent: 50,
    category: "Surveys & Games",
    isUnlocked: false,
    urlEndpoint: "/api/offerwall/bitlabs-url",
    badgeText: "Pending Approval",
    subtitle: "Complete surveys and games to earn Coins instantly",
    footerNote: "Powered by BitLabs · Coins credited automatically on completion",
  },
  {
    id: "cpxresearch",
    name: "CPX Research",
    initials: "CP",
    iconBg: "from-amber-500/30 to-orange-500/30 border-amber-500/30 text-amber-300",
    type: "SURVEY",
    rating: 4.9,
    tag: "Pending Approval",
    category: "Worldwide Surveys",
    isUnlocked: false,
    urlEndpoint: "/api/offerwall/cpx-url",
    badgeText: "Pending Approval",
    subtitle: "High-yield global surveys · Fast crediting",
    footerNote: "Powered by CPX Research · Credits verified via S2S callbacks",
  },
  {
    id: "lootably",
    name: "Lootably",
    initials: "Lo",
    iconBg: "from-emerald-500/30 to-teal-500/30 border-emerald-500/30 text-emerald-300",
    type: "OFFER",
    rating: 4.8,
    tag: "Games & Apps",
    category: "Games & Milestones",
    isUnlocked: false,
    urlEndpoint: "/api/offerwall/lootably-url",
    badgeText: "Coming Soon",
    subtitle: "Paying mobile games, apps, and sign-up tasks",
    footerNote: "Powered by Lootably · Rewards verified via SHA-256 postbacks",
  },
  {
    id: "monlix",
    name: "Monlix",
    initials: "Mx",
    iconBg: "from-sky-500/30 to-blue-500/30 border-sky-500/30 text-sky-300",
    type: "OFFER",
    rating: 4.7,
    tag: "Global Fill",
    category: "Games & Tasks",
    isUnlocked: false,
    urlEndpoint: "/api/offerwall/monlix-url",
    badgeText: "Coming Soon",
    subtitle: "Games, apps, surveys, and quick global tasks",
    footerNote: "Powered by Monlix · Rewards verified via S2S callbacks",
  },
  {
    id: "timewall",
    name: "TimeWall",
    initials: "TW",
    iconBg: "from-fuchsia-500/30 to-pink-500/30 border-fuchsia-500/30 text-fuchsia-300",
    type: "OFFER",
    rating: 4.6,
    tag: "Micro-Tasks",
    category: "Clicks & Micro-Tasks",
    isUnlocked: false,
    urlEndpoint: "/api/offerwall/timewall-url",
    badgeText: "Coming Soon",
    subtitle: "Quick clicks, visits, and micro-tasks worldwide",
    footerNote: "Powered by TimeWall · Rewards verified via SHA-256 postbacks",
  },
];

function OfferwallModal({
  partner,
  onClose,
}: {
  partner: PartnerConfig;
  onClose: () => void;
}) {
  const [iframeUrl, setIframeUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(partner.urlEndpoint)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        if (data.url) {
          setIframeUrl(data.url);
        } else {
          setError(data.message || `Failed to load ${partner.name}. Please try again.`);
        }
      })
      .catch(() => {
        if (!active) return;
        setError(`Network error loading ${partner.name}. Please check your connection.`);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [partner.name, partner.urlEndpoint]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md">
      <div className="relative w-full max-w-3xl h-[82vh] rounded-3xl overflow-hidden border border-white/15 shadow-2xl flex flex-col bg-zinc-950">
        {/* Header bar */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl bg-linear-to-tr border flex items-center justify-center font-black text-sm shrink-0 ${partner.iconBg}`}
            >
              {partner.initials}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-white truncate">
                {partner.name} Offerwall
              </p>
              <p className="text-[11px] text-zinc-400 truncate">{partner.subtitle}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-white transition-colors shrink-0 cursor-pointer"
            aria-label={`Close ${partner.name}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* iframe / Loading / Error states */}
        <div className="flex-1 relative">
          {isLoading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#F5F7FA]">
              <Loader2 className="w-8 h-8 text-[#1769D2] animate-spin" />
              <p className="text-sm text-[#64748B]">Loading {partner.name}...</p>
            </div>
          )}

          {error && !isLoading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#F5F7FA] p-6 text-center">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-xl">
                ⚠️
              </div>
              <p className="text-sm text-rose-700 font-medium">{error}</p>
              <button
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-[#1769D2] hover:bg-[#1558b0] text-white transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          )}

          {iframeUrl && !error && (
            <iframe
              src={iframeUrl}
              className="w-full h-full border-0"
              title={`${partner.name} Offerwall`}
              allow="camera; microphone"
              onLoad={() => setIsLoading(false)}
              onError={() => {
                setIsLoading(false);
                setError(`Failed to load ${partner.name}. Your browser may be blocking iframes.`);
              }}
            />
          )}
        </div>

        {/* Footer note */}
        <div className="px-4 sm:px-5 py-2.5 border-t border-[#E2E8F0] shrink-0 flex items-center justify-between gap-2 text-[11px] text-[#64748B] bg-white">
          <span className="truncate">{partner.footerNote}</span>
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        </div>
      </div>
    </div>
  );
}

export default function PartnerWalls() {
  const [selectedPartner, setSelectedPartner] = useState<PartnerConfig | null>(null);
  const [partners, setPartners] = useState<PartnerConfig[]>(PARTNER_WALLS);

  useEffect(() => {
    let active = true;
    fetch("/api/offerwall/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.providers) return;
        setPartners(
          PARTNER_WALLS.map((p) => {
            const status = data.providers[p.id];
            if (!status) return p;
            return {
              ...p,
              isUnlocked: Boolean(status.isUnlocked),
              badgeText: status.statusLabel || p.badgeText,
            };
          })
        );
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const handleOpenWall = (partner: PartnerConfig) => {
    if (!partner.isUnlocked) return;
    setSelectedPartner(partner);
  };

  return (
    <div className="w-full flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-base font-bold text-[#102A43] tracking-tight flex items-center gap-2 flex-wrap">
              Partner Offerwalls &amp; Surveys
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EAF3FF] text-[#1769D2]">
                Verified Payouts
              </span>
            </h3>
            <p className="text-xs text-[#64748B]">
              Global game offerwalls, micro-tasks, and survey routers.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {partners.map((partner) => (
            <div
              key={partner.id}
              className={`p-4 rounded-2xl bg-white border transition-all flex flex-col justify-between gap-3 ${
                partner.isUnlocked
                  ? "border-[#E2E8F0] hover:border-[#1769D2]/40 hover:shadow-xs"
                  : "border-[#E2E8F0] bg-[#F8FAFC] opacity-80"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${
                      partner.isUnlocked
                        ? "bg-[#EAF3FF] text-[#1769D2]"
                        : "bg-slate-200 text-slate-500"
                    }`}
                  >
                    {partner.initials}
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-bold text-sm text-[#102A43] truncate">
                      {partner.name}
                    </h4>
                    <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                      <div className="flex items-center text-amber-500 text-xs">
                        <Star className="w-3 h-3 fill-amber-400" />
                        <span className="font-bold ml-1 text-[#102A43] text-xs">
                          {partner.rating}
                        </span>
                      </div>
                      <span className="text-[#CBD5E1]">•</span>
                      <span className="text-xs text-[#64748B] truncate">
                        {partner.category}
                      </span>
                    </div>
                  </div>
                </div>

                {partner.bonusPercent && partner.isUnlocked && (
                  <span className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                    <Zap className="w-3 h-3 fill-emerald-600" />
                    +{partner.bonusPercent}%
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#E2E8F0] text-xs">
                {partner.isUnlocked ? (
                  <div className="flex items-center gap-1 text-emerald-600 font-semibold text-[11px]">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Unlocked &amp; Ready</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1 text-amber-700 font-semibold text-[11px]">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>{partner.badgeText}</span>
                  </div>
                )}

                <button
                  onClick={() => handleOpenWall(partner)}
                  disabled={!partner.isUnlocked}
                  className="px-3 py-1.5 rounded-xl bg-[#1769D2] hover:bg-[#1558b0] text-white font-bold text-xs transition-all flex items-center gap-1 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed cursor-pointer shadow-xs shrink-0"
                >
                  {partner.isUnlocked ? (
                    <>
                      <span>Open Wall</span>
                      <ExternalLink className="w-3 h-3" />
                    </>
                  ) : (
                    <>
                      <Lock className="w-3 h-3" />
                      <span>Locked</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {selectedPartner && (
        <OfferwallModal
          partner={selectedPartner}
          onClose={() => setSelectedPartner(null)}
        />
      )}
    </div>
  );
}
