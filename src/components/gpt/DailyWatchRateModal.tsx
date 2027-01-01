"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Play,
  Star,
  Ticket,
  Coins,
  X,
} from "lucide-react";
import {
  AD_CONFIG,
  hasLiveAdNetwork,
  triggerAdsterraDirectClick,
  triggerLiveAdWithMinWaitResult,
} from "@/lib/ads-config";
import { DAILY_WATCH_RATE_CONFIG } from "@/lib/daily-watch-rate-config";

export interface WatchRateStatus {
  utcDate: string;
  batchesCompleted: number;
  maxDailyBatches: number;
  adsPerBatch: number;
  adsCompleted: number;
  maxDailyAds: number;
  coinsPerBatch: number;
  ticketsPerBatch: number;
  remainingBatches: number;
}

const FALLBACK_CLIPS = [
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4",
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4",
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoy.mp4",
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4",
];

type ModalPhase = "ready" | "live_ad" | "popup_blocked" | "video_fallback" | "rating" | "submitting" | "done";

export function DailyWatchRateModal({
  isOpen,
  batchNumber,
  onClose,
  onCompleted,
}: {
  isOpen: boolean;
  batchNumber: number;
  onClose: () => void;
  onCompleted: (nextStatus: Partial<WatchRateStatus>) => void;
}) {
  const [adIndex, setAdIndex] = useState(1);
  const [tokens, setTokens] = useState<string[]>([]);
  const [phase, setPhase] = useState<ModalPhase>("ready");
  const [secondsLeft, setSecondsLeft] = useState<number>(DAILY_WATCH_RATE_CONFIG.fallbackAdSeconds);
  const [rating, setRating] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mountedRef = useRef(true);
  const currentTokenRef = useRef<string | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimer();
    };
  }, [clearTimer]);

  const finishCurrentAd = useCallback(
    (stepIndex: number) => {
      clearTimer();
      const stepToken = currentTokenRef.current;
      currentTokenRef.current = null;
      if (!stepToken) {
        setError("Ad session token missing. Please restart this ad.");
        setPhase("ready");
        return;
      }

      setTokens((prev) => {
        const next = [...prev, stepToken];
        return next;
      });

      if (stepIndex >= DAILY_WATCH_RATE_CONFIG.adsPerBatch) {
        setPhase("rating");
      } else {
        setAdIndex(stepIndex + 1);
        setPhase("ready");
      }
    },
    [clearTimer]
  );

  const runFallbackVideo = useCallback(
    (stepIndex: number, durationSec: number) => {
      clearTimer();
      setSecondsLeft(durationSec);
      setPhase("video_fallback");
      if (videoRef.current) {
        videoRef.current.currentTime = 0;
        videoRef.current.play().catch(() => {});
      }

      let elapsed = 0;
      timerRef.current = setInterval(() => {
        if (document.hidden) return;
        elapsed += 1;
        const left = Math.max(0, durationSec - elapsed);
        setSecondsLeft(left);
        if (elapsed >= durationSec) {
          finishCurrentAd(stepIndex);
        }
      }, 1000);
    },
    [clearTimer, finishCurrentAd]
  );

  const handleStartAd = async () => {
    setError(null);
    const stepIndex = adIndex;

    try {
      const res = await fetch("/api/tasks/watch-rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start_ad", adIndex: stepIndex }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || "Unable to start sponsor ad.");
        return;
      }

      if (!mountedRef.current) return;
      currentTokenRef.current = data.adToken;

      if (hasLiveAdNetwork(AD_CONFIG.network)) {
        setPhase("live_ad");
        const result = await triggerLiveAdWithMinWaitResult(5200);
        if (!mountedRef.current) return;

        if (result.completed) {
          finishCurrentAd(stepIndex);
          return;
        }
        if (result.popupBlocked) {
          setPhase("popup_blocked");
          return;
        }
      }

      runFallbackVideo(
        stepIndex,
        Number(data.fallbackAdSeconds) || DAILY_WATCH_RATE_CONFIG.fallbackAdSeconds
      );
    } catch (err: any) {
      if (!mountedRef.current) return;
      setError(err?.message || "Network error starting ad.");
      setPhase("ready");
    }
  };

  const handleManualOpenLiveAd = async () => {
    setError(null);
    setPhase("live_ad");
    try {
      const result = await triggerAdsterraDirectClick(AD_CONFIG, 5200);
      if (!mountedRef.current) return;
      if (result.completed) {
        finishCurrentAd(adIndex);
        return;
      }
      if (result.popupBlocked) {
        setPhase("popup_blocked");
        return;
      }
    } catch {
      // Fall through to video fallback
    }
    if (!mountedRef.current) return;
    runFallbackVideo(adIndex, DAILY_WATCH_RATE_CONFIG.fallbackAdSeconds);
  };

  const handleSubmitRating = async () => {
    if (rating < 1 || rating > 5) {
      setError("Please tap 1 to 5 stars to submit your rating.");
      return;
    }

    setError(null);
    setPhase("submitting");
    try {
      const res = await fetch("/api/tasks/watch-rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "complete_batch",
          tokens,
          rating,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || "Unable to claim batch reward.");
        setPhase("rating");
        return;
      }

      setSuccessMsg(
        data.message ||
          `+${DAILY_WATCH_RATE_CONFIG.coinsPerBatch} Coins and +${DAILY_WATCH_RATE_CONFIG.ticketsPerBatch} Ticket earned!`
      );
      setPhase("done");

      window.dispatchEvent(
        new CustomEvent("balance-updated", {
          detail: {
            coinsDelta: data.coinsEarned ?? DAILY_WATCH_RATE_CONFIG.coinsPerBatch,
            newTickets: data.newTickets,
          },
        })
      );

      onCompleted({
        batchesCompleted: data.batchesCompleted,
        adsCompleted: data.adsCompleted,
        remainingBatches: data.remainingBatches,
      });
    } catch (err: any) {
      setError(err?.message || "Network error submitting rating.");
      setPhase("rating");
    }
  };

  if (!isOpen) return null;

  const progressPct =
    phase === "rating" || phase === "submitting" || phase === "done"
      ? 100
      : Math.round(((adIndex - 1) / DAILY_WATCH_RATE_CONFIG.adsPerBatch) * 100);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="relative w-full max-w-md rounded-3xl bg-white border border-[#E2E8F0] shadow-2xl overflow-hidden text-[#102A43]">
        {/* Header */}
        <div className="p-4 border-b border-[#E2E8F0] flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#EAF3FF] text-[#1769D2]">
                Daily Task
              </span>
              <span className="text-[10px] font-semibold text-[#64748B]">
                Batch {batchNumber}/{DAILY_WATCH_RATE_CONFIG.maxDailyBatches}
              </span>
            </div>
            <h3 className="text-base font-bold text-[#102A43] mt-1">
              Watch &amp; Rate Video Ads
            </h3>
          </div>
          <button
            onClick={() => {
              clearTimer();
              onClose();
            }}
            aria-label="Close"
            className="w-7 h-7 rounded-lg hover:bg-gray-100 text-[#64748B] hover:text-[#102A43] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="px-4 pt-3">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#64748B] mb-1">
            <span>
              {phase === "rating" || phase === "submitting"
                ? "All 5 ads watched — rate to claim!"
                : phase === "done"
                ? "Batch completed!"
                : `Ad ${adIndex} of ${DAILY_WATCH_RATE_CONFIG.adsPerBatch}`}
            </span>
            <span className="text-[#1769D2]">{progressPct}%</span>
          </div>
          <div className="h-2 rounded-full bg-[#EAF3FF] overflow-hidden">
            <div
              className="h-full bg-[#1769D2] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Body */}
        <div className="p-4 flex flex-col gap-3">
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
              {error}
            </div>
          )}

          {phase === "ready" && (
            <div className="rounded-2xl bg-[#F5F7FA] border border-[#E2E8F0] p-5 text-center flex flex-col items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[#EAF3FF] text-[#1769D2] flex items-center justify-center">
                <Play className="w-6 h-6 ml-0.5" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#102A43]">
                  Ready for Sponsor Clip {adIndex} of {DAILY_WATCH_RATE_CONFIG.adsPerBatch}
                </p>
                <p className="text-xs text-[#64748B] mt-1">
                  Watch all 5 short ads and answer 1 quick rating question to claim{" "}
                  <strong>
                    +{DAILY_WATCH_RATE_CONFIG.coinsPerBatch} Coins &amp; +{DAILY_WATCH_RATE_CONFIG.ticketsPerBatch} Ticket
                  </strong>
                  .
                </p>
              </div>
              <button
                onClick={handleStartAd}
                className="w-full py-2.5 rounded-xl bg-[#1769D2] hover:bg-[#1558b0] text-white font-bold text-xs transition-all cursor-pointer shadow-xs"
              >
                Watch Ad {adIndex} of {DAILY_WATCH_RATE_CONFIG.adsPerBatch}
              </button>
            </div>
          )}

          {phase === "live_ad" && (
            <div className="rounded-2xl bg-[#0F172A] text-white p-6 text-center flex flex-col items-center gap-2">
              <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
              <p className="text-sm font-bold">Sponsor Ad Active…</p>
              <p className="text-xs text-slate-300">
                Keep the opened sponsor tab open for 10 seconds to complete ad {adIndex} of{" "}
                {DAILY_WATCH_RATE_CONFIG.adsPerBatch}.
              </p>
            </div>
          )}

          {phase === "popup_blocked" && (
            <div className="rounded-2xl bg-[#0F172A] text-white p-5 text-center flex flex-col items-center gap-3">
              <p className="text-sm font-bold">Open Sponsor Ad to Continue</p>
              <p className="text-xs text-slate-300">
                Your browser blocked the automatic tab. Click below and keep it open for 10 seconds.
              </p>
              <button
                onClick={handleManualOpenLiveAd}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Open Sponsor Ad (10s)</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() =>
                  runFallbackVideo(adIndex, DAILY_WATCH_RATE_CONFIG.fallbackAdSeconds)
                }
                className="text-[11px] text-slate-300 hover:text-white underline cursor-pointer"
              >
                Use built-in clip instead
              </button>
            </div>
          )}

          {phase === "video_fallback" && (
            <div className="relative rounded-2xl overflow-hidden bg-black aspect-video border border-[#E2E8F0]">
              <video
                ref={videoRef}
                src={FALLBACK_CLIPS[(adIndex - 1) % FALLBACK_CLIPS.length]}
                muted
                playsInline
                autoPlay
                className="w-full h-full object-cover"
              />
              <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-full bg-black/75 text-white text-xs font-mono font-bold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Ad {adIndex}/5 · {secondsLeft}s left</span>
              </div>
            </div>
          )}

          {(phase === "rating" || phase === "submitting") && (
            <div className="rounded-2xl bg-[#F5F7FA] border border-[#E2E8F0] p-5 text-center flex flex-col items-center gap-3">
              <p className="text-sm font-bold text-[#102A43]">
                Quick 1-Question Rating
              </p>
              <p className="text-xs text-[#64748B]">
                How relevant or interesting were the ads you just watched?
              </p>

              <div className="flex items-center justify-center gap-2 py-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    disabled={phase === "submitting"}
                    onClick={() => {
                      setRating(star);
                      setError(null);
                    }}
                    aria-label={`Rate ${star} stars`}
                    className="p-1 cursor-pointer transition-transform hover:scale-110 disabled:opacity-60"
                  >
                    <Star
                      className={`w-7 h-7 ${
                        star <= rating
                          ? "fill-amber-400 text-amber-400"
                          : "text-slate-300"
                      }`}
                    />
                  </button>
                ))}
              </div>

              <button
                onClick={handleSubmitRating}
                disabled={phase === "submitting"}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {phase === "submitting" ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Claiming Reward…</span>
                  </>
                ) : (
                  <>
                    <span>
                      Submit Rating &amp; Claim +{DAILY_WATCH_RATE_CONFIG.coinsPerBatch} Coins +{" "}
                      {DAILY_WATCH_RATE_CONFIG.ticketsPerBatch} Ticket
                    </span>
                  </>
                )}
              </button>
            </div>
          )}

          {phase === "done" && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 text-center flex flex-col items-center gap-2.5">
              <CheckCircle2 className="w-10 h-10 text-emerald-600" />
              <p className="text-sm font-bold text-emerald-900">Reward Added!</p>
              <p className="text-xs text-emerald-800">{successMsg}</p>
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-emerald-200">
                  <Coins className="w-3.5 h-3.5" /> +{DAILY_WATCH_RATE_CONFIG.coinsPerBatch} Coins
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-emerald-200">
                  <Ticket className="w-3.5 h-3.5" /> +{DAILY_WATCH_RATE_CONFIG.ticketsPerBatch} Ticket
                </span>
              </div>
              <button
                onClick={onClose}
                className="w-full mt-1 py-2.5 rounded-xl bg-[#1769D2] hover:bg-[#1558b0] text-white font-bold text-xs cursor-pointer"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
