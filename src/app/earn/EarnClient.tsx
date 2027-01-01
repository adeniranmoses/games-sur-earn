"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Image from "next/image";
import { Coins, Loader2, ExternalLink, CheckCircle2, RefreshCw, Play, Ticket } from "lucide-react";
import PartnerWalls from "@/components/gpt/PartnerWalls";
import { ArcadeHub } from "@/components/games/ArcadeHub";
import { Leaderboard } from "@/components/gpt/Leaderboard";
import {
  DailyWatchRateModal,
  type WatchRateStatus,
} from "@/components/gpt/DailyWatchRateModal";
import { DAILY_WATCH_RATE_CONFIG } from "@/lib/daily-watch-rate-config";

interface OfferMilestone {
  id: string;
  name: string;
  points: number;
  payable: boolean;
}

interface Offer {
  id: string;
  provider: string;
  title: string;
  description: string;
  category: "GAME" | "SURVEY" | "APP" | "VIDEO" | "SIGNUP";
  difficulty: string;
  rewardCoins: number;
  timeEstimate: string;
  device: string;
  countryCode: string;
  iconUrl: string | null;
  instructions: string | null;
  externalUrl: string | null;
  confirmationTime?: string | null;
  disclaimer?: string | null;
  events?: OfferMilestone[];
  isLive?: boolean;
}

function isSafeHttpUrl(url?: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function resolveOfferLaunchUrl(externalUrl?: string | null, userId?: string): string | null {
  if (!isSafeHttpUrl(externalUrl)) return null;
  if (!userId) return externalUrl;
  const encodedUid = encodeURIComponent(userId);
  return externalUrl
    .replace(/\{userId\}/gi, encodedUid)
    .replace(/\{uid\}/gi, encodedUid);
}

async function requestBitlabsOffers(signal?: AbortSignal): Promise<{
  configured: boolean;
  offers: Offer[];
  error: string | null;
}> {
  const res = await fetch("/api/offerwall/bitlabs-offers", {
    cache: "no-store",
    signal,
  });
  if (!res.ok) {
    throw new Error("Unable to load BitLabs offers.");
  }
  const data = await res.json();
  const offers = Array.isArray(data.offers)
    ? data.offers.map((o: Offer) => ({ ...o, isLive: true }))
    : [];
  return {
    configured: data.configured !== false,
    offers,
    error: data.error ? String(data.error) : null,
  };
}

export default function EarnClient({
  offers,
  userId,
  isAdmin = false,
}: {
  offers: Offer[];
  userId?: string;
  isAdmin?: boolean;
}) {
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [selectedOffer, setSelectedOffer] = useState<Offer | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulationMsg, setSimulationMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [bitlabsOffers, setBitlabsOffers] = useState<Offer[]>([]);
  const [isLoadingBitlabs, setIsLoadingBitlabs] = useState<boolean>(true);
  const [bitlabsError, setBitlabsError] = useState<string | null>(null);
  const [bitlabsConfigured, setBitlabsConfigured] = useState<boolean>(true);
  const [failedIcons, setFailedIcons] = useState<Record<string, boolean>>({});
  const [watchRateStatus, setWatchRateStatus] = useState<WatchRateStatus>({
    utcDate: "",
    batchesCompleted: 0,
    maxDailyBatches: DAILY_WATCH_RATE_CONFIG.maxDailyBatches,
    adsPerBatch: DAILY_WATCH_RATE_CONFIG.adsPerBatch,
    adsCompleted: 0,
    maxDailyAds: DAILY_WATCH_RATE_CONFIG.maxDailyAds,
    coinsPerBatch: DAILY_WATCH_RATE_CONFIG.coinsPerBatch,
    ticketsPerBatch: DAILY_WATCH_RATE_CONFIG.ticketsPerBatch,
    remainingBatches: DAILY_WATCH_RATE_CONFIG.maxDailyBatches,
  });
  const [showWatchRateModal, setShowWatchRateModal] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/tasks/watch-rate", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.batchesCompleted === "number") {
          setWatchRateStatus(data);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const applyBitlabsResult = useCallback(
    (result: { configured: boolean; offers: Offer[]; error: string | null }) => {
      setBitlabsConfigured(result.configured);
      setBitlabsOffers(result.offers);
      setBitlabsError(result.error);
    },
    []
  );

  const fetchBitlabsOffers = useCallback(async () => {
    setIsLoadingBitlabs(true);
    setBitlabsError(null);
    try {
      const result = await requestBitlabsOffers();
      applyBitlabsResult(result);
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      setBitlabsError(err?.message || "Unable to load BitLabs offers.");
    } finally {
      setIsLoadingBitlabs(false);
    }
  }, [applyBitlabsResult]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    (async () => {
      try {
        const result = await requestBitlabsOffers(controller.signal);
        if (!active) return;
        applyBitlabsResult(result);
      } catch (err: any) {
        if (!active || err?.name === "AbortError") return;
        setBitlabsError(err?.message || "Unable to load BitLabs offers.");
      } finally {
        if (active) {
          setIsLoadingBitlabs(false);
        }
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [applyBitlabsResult]);

  const combinedOffers = useMemo(() => {
    // Hide unlinked "Watch & Rate Video Advertisements" placeholder since it is now
    // replaced by the real Daily Watch & Rate mission card below.
    const visibleDbOffers = offers.filter((o) => {
      const isLegacyWatchRate =
        !isSafeHttpUrl(o.externalUrl) &&
        o.title.toLowerCase().includes("watch & rate video");
      return !isLegacyWatchRate;
    });

    if (bitlabsOffers.length > 0) {
      // Keep admin-configured DB offers with tracking links alongside live BitLabs offers;
      // hide unlinked preview placeholders once live offers are available.
      const linkedDbOffers = visibleDbOffers.filter((o) => isSafeHttpUrl(o.externalUrl));
      return [...bitlabsOffers, ...linkedDbOffers];
    }
    return visibleDbOffers;
  }, [bitlabsOffers, offers]);

  const categories = ["ALL", "DAILY", "GAME", "SURVEY", "APP", "VIDEO", "SIGNUP"];

  const showDailyWatchRateCard =
    selectedCategory === "ALL" || selectedCategory === "DAILY" || selectedCategory === "VIDEO";

  const filteredOffers =
    selectedCategory === "ALL"
      ? combinedOffers
      : selectedCategory === "DAILY"
      ? []
      : combinedOffers.filter((o) => o.category === selectedCategory);

  const selectedLaunchUrl = selectedOffer
    ? resolveOfferLaunchUrl(selectedOffer.externalUrl, userId)
    : null;

  const handleSimulateCompletion = async () => {
    if (!selectedOffer) return;
    setIsSimulating(true);
    setSimulationMsg(null);

    try {
      // Secret is kept server-side — client calls a proxy route that adds it
      const res = await fetch("/api/webhooks/simulate-offer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerId: selectedOffer.id,
          amount: selectedOffer.rewardCoins,
          provider: selectedOffer.provider,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to process postback.");

      setSimulationMsg({
        type: "success",
        text: `Success! +${selectedOffer.rewardCoins.toLocaleString()} Coins credited to your ledger.`,
      });

      // Dispatch balance update
      window.dispatchEvent(
        new CustomEvent("balance-updated", {
          detail: { coinsDelta: selectedOffer.rewardCoins },
        })
      );
    } catch (err: any) {
      setSimulationMsg({ type: "error", text: err.message || "Simulation failed." });
    } finally {
      setIsSimulating(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* ── ARCADE & MINI-GAMES SECTION ── */}
      <section>
        <ArcadeHub />
      </section>

      {/* ── PARTNER OFFERWALL ROUTERS (BitLabs & CPX Research) ── */}
      <section>
        <PartnerWalls />
      </section>

      {/* ── TOP EARNERS LEADERBOARD BONUS RACE ── */}
      <section>
        <Leaderboard />
      </section>

      {/* ── OFFERS MARKETPLACE ── */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#EAF3FF] flex items-center justify-center shrink-0">
              <Coins className="w-4 h-4 text-[#1769D2]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[#102A43] tracking-tight">Direct Tasks</h2>
                {bitlabsOffers.length > 0 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    {bitlabsOffers.length} BitLabs Live
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#64748B]">
                High-paying game milestones, surveys, and app downloads
              </p>
            </div>
          </div>

          {/* Category Navigation Pills + Refresh */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all shrink-0 cursor-pointer ${
                  selectedCategory === cat
                    ? "bg-[#1769D2] text-white shadow-xs"
                    : "bg-white border border-[#E2E8F0] text-[#64748B] hover:text-[#102A43] hover:bg-gray-50"
                }`}
              >
                {cat === "ALL" ? "All Tasks" : cat}
              </button>
            ))}

            <button
              onClick={() => fetchBitlabsOffers()}
              disabled={isLoadingBitlabs}
              title="Refresh BitLabs offers"
              aria-label="Refresh BitLabs offers"
              className="p-1.5 rounded-full bg-white border border-[#E2E8F0] text-[#64748B] hover:text-[#102A43] hover:bg-gray-50 transition-all shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingBitlabs ? "animate-spin text-[#1769D2]" : ""}`} />
            </button>
          </div>
        </div>

        {/* BitLabs Offers status banner (only when loading, error, or 0 live offers returned) */}
        {isLoadingBitlabs && bitlabsOffers.length === 0 && (
          <div className="px-3.5 py-2.5 rounded-xl bg-white border border-[#E2E8F0] text-xs text-[#64748B] flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1769D2]" />
            <span>Loading live BitLabs offers for your device and region…</span>
          </div>
        )}

        {!isLoadingBitlabs && bitlabsError && isAdmin && (
          <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center justify-between gap-3">
            <span>
              <strong>BitLabs Offers (Admin):</strong> {bitlabsError}
            </span>
            <button
              onClick={() => fetchBitlabsOffers()}
              className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold text-[11px] hover:bg-amber-100 transition-colors shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {!isLoadingBitlabs && !bitlabsError && bitlabsConfigured && bitlabsOffers.length === 0 && isAdmin && (
          <div className="px-3.5 py-2.5 rounded-xl bg-[#EAF3FF]/60 border border-[#BFDBFE] text-xs text-[#102A43] flex items-center justify-between gap-3">
            <span>
              <strong>Admin:</strong> No live BitLabs offers matched your current IP/device yet. Make sure{" "}
              <strong>Offers</strong> are enabled in your BitLabs Dashboard.
            </span>
            <button
              onClick={() => fetchBitlabsOffers()}
              className="px-2.5 py-1 rounded-lg bg-white border border-[#BFDBFE] text-[#1769D2] font-bold text-[11px] hover:bg-[#EAF3FF] transition-colors shrink-0 cursor-pointer"
            >
              Refresh
            </button>
          </div>
        )}

        {!isLoadingBitlabs && !isAdmin && bitlabsOffers.length === 0 && (
          <div className="px-3.5 py-2.5 rounded-xl bg-[#EAF3FF]/60 border border-[#BFDBFE] text-xs text-[#102A43]">
            More live partner games are rolling out soon. Play the Arcade Games above to earn instant Coins &amp; Tickets!
          </div>
        )}

        {/* Offer Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {/* Separate Daily Watch & Rate Video Ads Mission (does not affect /ads) */}
          {showDailyWatchRateCard && (
            <div className="group relative flex flex-col justify-between p-4 rounded-2xl bg-white border border-[#BFDBFE] hover:border-[#1769D2]/60 hover:shadow-sm transition-all duration-200">
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[#1769D2] text-white">
                      DAILY
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[#EAF3FF] text-[#1769D2]">
                      VIDEO
                    </span>
                  </div>
                  <span className="text-[10px] text-[#64748B] font-semibold shrink-0">
                    {watchRateStatus.adsCompleted}/{watchRateStatus.maxDailyAds} ads today
                  </span>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[#EAF3FF] text-[#1769D2] flex items-center justify-center shrink-0">
                    <Play className="w-5 h-5 ml-0.5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[#102A43]">
                      Watch &amp; Rate Video Advertisements
                    </h3>
                    <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                      Watch 5 short sponsor ads + 1 quick star rating per batch (up to 4 batches / 20 ads daily).
                    </p>
                  </div>
                </div>

                <div className="mt-3">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-[#64748B] mb-1">
                    <span>
                      Batch {watchRateStatus.batchesCompleted}/{watchRateStatus.maxDailyBatches} completed
                    </span>
                    <span>Resets midnight UTC</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#EAF3FF] overflow-hidden">
                    <div
                      className="h-full bg-[#1769D2] transition-all duration-300"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (watchRateStatus.adsCompleted / watchRateStatus.maxDailyAds) * 100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-bold text-[#1769D2]">
                    +{watchRateStatus.coinsPerBatch} Coins
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md">
                    <Ticket className="w-3 h-3" /> +{watchRateStatus.ticketsPerBatch} Ticket
                  </span>
                  <span className="text-[10px] text-[#64748B]">/batch</span>
                </div>

                {watchRateStatus.remainingBatches > 0 ? (
                  <button
                    onClick={() => setShowWatchRateModal(true)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#1769D2] hover:bg-[#1558b0] text-white font-bold text-xs transition-all shadow-xs active:scale-95 cursor-pointer shrink-0"
                  >
                    Start Batch {watchRateStatus.batchesCompleted + 1}/{watchRateStatus.maxDailyBatches}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-xs shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Done Today
                  </span>
                )}
              </div>
            </div>
          )}

          {filteredOffers.length === 0 && !showDailyWatchRateCard ? (
            <div className="col-span-full py-12 text-center text-[#64748B] text-xs bg-white rounded-2xl border border-[#E2E8F0]">
              No tasks currently available in this category. Check back shortly!
            </div>
          ) : (
            filteredOffers.map((offer) => {
              const showIcon = isSafeHttpUrl(offer.iconUrl) && !failedIcons[offer.id];
              return (
                <div
                  key={offer.id}
                  className="group relative flex flex-col justify-between p-4 rounded-2xl bg-white border border-[#E2E8F0] hover:border-[#1769D2]/40 hover:shadow-sm transition-all duration-200"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[#EAF3FF] text-[#1769D2]">
                          {offer.category}
                        </span>
                        {offer.isLive && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                            BitLabs
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-[#64748B] font-medium shrink-0">
                        {offer.timeEstimate}
                      </span>
                    </div>

                    <div className="flex items-start gap-3">
                      {showIcon && (
                        <Image
                          src={offer.iconUrl!}
                          alt={offer.title}
                          width={44}
                          height={44}
                          unoptimized
                          onError={() =>
                            setFailedIcons((prev) => ({ ...prev, [offer.id]: true }))
                          }
                          className="w-11 h-11 rounded-xl object-cover border border-[#E2E8F0] shrink-0 bg-[#F5F7FA]"
                        />
                      )}
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[#102A43] group-hover:text-[#1769D2] transition-colors line-clamp-1">
                          {offer.title}
                        </h3>

                        <p className="text-xs text-[#64748B] mt-1 line-clamp-2 leading-relaxed">
                          {offer.description}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#E2E8F0] flex items-center justify-between">
                    <div>
                      <span className="text-base font-bold text-[#102A43] tracking-tight">
                        ${(offer.rewardCoins / 1000).toFixed(2)}
                      </span>
                      <span className="text-[11px] font-semibold text-[#1769D2] ml-1">
                        +{offer.rewardCoins.toLocaleString()} Coins
                      </span>
                    </div>

                    <button
                      onClick={() => {
                        setSelectedOffer(offer);
                        setSimulationMsg(null);
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-[#1769D2] hover:bg-[#1558b0] text-white font-bold text-xs transition-all shadow-xs active:scale-95 cursor-pointer"
                    >
                      Start Task
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* ── Daily Watch & Rate Video Ads Modal ── */}
      {showWatchRateModal && (
        <DailyWatchRateModal
          isOpen={showWatchRateModal}
          batchNumber={Math.min(
            watchRateStatus.maxDailyBatches,
            watchRateStatus.batchesCompleted + 1
          )}
          onClose={() => setShowWatchRateModal(false)}
          onCompleted={(next) => {
            setWatchRateStatus((prev) => ({
              ...prev,
              ...next,
            }));
          }}
        />
      )}

      {/* ── Task Details / Completion Modal ── */}
      {selectedOffer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="relative w-full max-w-md max-h-[90vh] overflow-y-auto p-6 rounded-3xl bg-white border border-[#E2E8F0] shadow-2xl flex flex-col gap-4 text-[#102A43]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                {isSafeHttpUrl(selectedOffer.iconUrl) && !failedIcons[selectedOffer.id] && (
                  <Image
                    src={selectedOffer.iconUrl}
                    alt={selectedOffer.title}
                    width={48}
                    height={48}
                    unoptimized
                    onError={() =>
                      setFailedIcons((prev) => ({ ...prev, [selectedOffer.id]: true }))
                    }
                    className="w-12 h-12 rounded-2xl object-cover border border-[#E2E8F0] shrink-0 bg-[#F5F7FA]"
                  />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-[#EAF3FF] text-[#1769D2]">
                      {selectedOffer.category}
                    </span>
                    {selectedOffer.isLive && (
                      <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                        BitLabs Live
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-bold text-[#102A43] mt-1">{selectedOffer.title}</h3>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Est. time: {selectedOffer.timeEstimate} · Difficulty: {selectedOffer.difficulty}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedOffer(null)}
                className="w-7 h-7 rounded-lg hover:bg-gray-100 text-[#64748B] hover:text-[#102A43] transition-colors flex items-center justify-center cursor-pointer font-bold shrink-0"
              >
                ✕
              </button>
            </div>

            {/* Payout Banner */}
            <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#64748B]">Reward on Completion:</span>
              <div className="text-right">
                <span className="text-base font-bold text-[#102A43]">
                  ${(selectedOffer.rewardCoins / 1000).toFixed(2)} USD
                </span>
                <span className="text-[11px] font-bold text-[#1769D2] block">
                  +{selectedOffer.rewardCoins.toLocaleString()} Coins
                </span>
              </div>
            </div>

            {/* Instructions */}
            <div className="flex flex-col gap-1.5 text-xs text-[#64748B] leading-relaxed">
              <strong className="text-[#102A43]">Completion Instructions:</strong>
              <p className="whitespace-pre-line">
                {selectedOffer.instructions ||
                  "Install the application, open it, and reach the required level or complete the survey to earn your coins."}
              </p>
            </div>

            {/* BitLabs Offer Milestones */}
            {selectedOffer.events && selectedOffer.events.length > 0 && (
              <div className="flex flex-col gap-2">
                <strong className="text-xs text-[#102A43]">Reward Milestones:</strong>
                <div className="rounded-xl border border-[#E2E8F0] divide-y divide-[#E2E8F0] bg-[#F8FAFC]">
                  {selectedOffer.events.map((ev) => (
                    <div
                      key={ev.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-[#102A43] font-medium">{ev.name}</span>
                      <span className="font-bold text-[#1769D2] shrink-0">
                        +{ev.points.toLocaleString()} Coins
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedOffer.disclaimer && (
              <p className="text-[10px] text-[#64748B] leading-relaxed">
                {selectedOffer.disclaimer}
              </p>
            )}

            {/* Simulation feedback message */}
            {simulationMsg && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold border ${
                  simulationMsg.type === "success"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-rose-50 border-rose-200 text-rose-800"
                }`}
              >
                {simulationMsg.text}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex items-center gap-2 pt-2">
              {selectedLaunchUrl ? (
                <a
                  href={selectedLaunchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-2.5 rounded-xl bg-[#1769D2] hover:bg-[#1558b0] text-white font-bold text-xs transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer text-center"
                >
                  <span>Start Task</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <div className="flex-1 text-[11px] text-[#64748B] italic text-center py-2">
                  Preview task only — no launch link configured yet. Try Survey Routers or Arcade Games above.
                </div>
              )}

              {/* Admin-only test completion */}
              {isAdmin && (
                <button
                  onClick={handleSimulateCompletion}
                  disabled={isSimulating}
                  className="py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                  title="Admin-only credit simulation"
                >
                  {isSimulating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Verifying…</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Admin Credit</span>
                    </>
                  )}
                </button>
              )}

              <button
                onClick={() => setSelectedOffer(null)}
                className="px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-[#102A43] font-bold text-xs transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
