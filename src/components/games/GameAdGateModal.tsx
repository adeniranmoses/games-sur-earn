"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { Loader2, Volume2, VolumeX, Sparkles, ExternalLink } from "lucide-react";
import {
  AD_CONFIG,
  hasLiveAdNetwork,
  triggerAdsterraDirectClick,
  triggerLiveAdWithMinWaitResult,
} from "@/lib/ads-config";

interface GameAdGateModalProps {
  isOpen: boolean;
  gameTitle: string;
  gameIcon?: string;
  onAdCompleted: (adPassToken?: string) => void;
  onCancel: () => void;
}

const SAMPLE_ADS = [
  {
    title: "⚔️ Raid of Champions: Fantasy MMO",
    sponsor: "Epic Game Studios &bull; Verified Partner",
    videoSrc: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
    duration: 15,
  },
  {
    title: "🚀 Starfield Odyssey: Infinite Galaxy",
    sponsor: "Top Cloud Games &bull; Direct Sponsor",
    videoSrc: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4",
    duration: 15,
  },
  {
    title: "🏎️ Nitro Speed: Hyper Street Racer",
    sponsor: "Mobile Arcade Network &bull; Verified",
    videoSrc: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4",
    duration: 15,
  },
];

function GameAdGateModalContent({
  gameTitle,
  gameIcon = "🎮",
  onAdCompleted,
  onCancel,
}: Omit<GameAdGateModalProps, "isOpen">) {
  const [adIndex] = useState(() => Math.floor(Math.random() * SAMPLE_ADS.length));
  const activeAd = SAMPLE_ADS[adIndex];

  const [secondsLeft, setSecondsLeft] = useState<number>(activeAd.duration);
  const [progress, setProgress] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [isPausedDueToBlur, setIsPausedDueToBlur] = useState<boolean>(false);
  const [isClaiming, setIsClaiming] = useState<boolean>(false);
  const [isLiveWatching, setIsLiveWatching] = useState<boolean>(() =>
    hasLiveAdNetwork(AD_CONFIG.network)
  );
  const [showsCoinReward, setShowsCoinReward] = useState<boolean>(true);
  const [gateError, setGateError] = useState<string | null>(null);
  const [popupBlocked, setPopupBlocked] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedRef = useRef<number>(0);
  const sessionTokenRef = useRef<string | null>(null);
  const rewardEligibleRef = useRef<boolean>(true);
  const skipCoinClaimRef = useRef<boolean>(false);
  const startPromiseRef = useRef<Promise<void> | null>(null);
  const onAdCompletedRef = useRef(onAdCompleted);
  const hasFinishedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    onAdCompletedRef.current = onAdCompleted;
  }, [onAdCompleted]);

  const finishAdAndUnlock = useCallback(async (isLiveAd = false) => {
    if (!mountedRef.current || hasFinishedRef.current) return;
    hasFinishedRef.current = true;
    setIsLiveWatching(false);
    setPopupBlocked(false);
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
    setIsClaiming(true);

    let adPassToken: string | undefined;
    let lastErrorMsg: string | null = null;

    try {
      if (startPromiseRef.current) {
        await startPromiseRef.current;
      }

      const token = sessionTokenRef.current;
      if (token) {
        // Attempt to claim standard ad reward coins if user hasn't hit today's ad cap
        // and wasn't downgraded to game-pass-only fallback after live ad failure
        if (rewardEligibleRef.current && !skipCoinClaimRef.current) {
          const res = await fetch("/api/ads/watch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "claim",
              sessionToken: token,
              isLiveAd: isLiveAd === true,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.gamePassToken) {
            adPassToken = data.gamePassToken;
          } else if (!res.ok) {
            lastErrorMsg = data.message || "Unable to claim sponsor ad reward.";
          }
          if (res.ok && data.coinsEarned) {
            window.dispatchEvent(
              new CustomEvent("balance-updated", {
                detail: { coinsDelta: data.coinsEarned },
              })
            );
          }
        }

        // Fallback to game_pass-only unlock if coin cap reached, claim skipped, or claim failed
        if (!adPassToken) {
          const passRes = await fetch("/api/ads/watch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "game_pass",
              sessionToken: token,
              isLiveAd: isLiveAd === true,
            }),
          });
          const passData = await passRes.json().catch(() => ({}));
          if (passRes.ok && passData.gamePassToken) {
            adPassToken = passData.gamePassToken;
            lastErrorMsg = null;
          } else if (!passRes.ok) {
            lastErrorMsg = passData.message || lastErrorMsg || "Unable to verify ad completion.";
          }
        }
      } else {
        lastErrorMsg = "Ad session expired before verification. Please try again.";
      }
    } catch (err: any) {
      lastErrorMsg = err?.message || "Network error verifying sponsor ad.";
    } finally {
      if (mountedRef.current) {
        setIsClaiming(false);
        if (adPassToken) {
          onAdCompletedRef.current(adPassToken);
        } else {
          setGateError(
            lastErrorMsg || "Unable to verify sponsor ad completion. Please try again."
          );
        }
      }
    }
  }, []);

  const startFallbackPlayer = useCallback(() => {
    if (!mountedRef.current || hasFinishedRef.current) return;
    setPopupBlocked(false);
    setIsLiveWatching(false);
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(() => {});
    }

    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      if (document.hidden) return;

      elapsedRef.current += 1;
      const current = elapsedRef.current;
      const dur = activeAd.duration;
      const pct = Math.min((current / dur) * 100, 100);

      setProgress(pct);
      setSecondsLeft(Math.max(0, dur - current));

      if (current >= dur) {
        if (timerRef.current) clearInterval(timerRef.current);
        finishAdAndUnlock(false);
      }
    }, 1000);
  }, [activeAd.duration, finishAdAndUnlock]);

  const handleManualAdsterraClick = async () => {
    if (hasFinishedRef.current || isClaiming) return;
    setPopupBlocked(false);
    setIsLiveWatching(true);
    try {
      const result = await triggerAdsterraDirectClick();
      if (!mountedRef.current) return;
      if (result.completed) {
        finishAdAndUnlock(true);
        return;
      }
      if (result.popupBlocked) {
        setIsLiveWatching(false);
        setPopupBlocked(true);
        return;
      }
    } catch {
      // Fall through to video fallback
    }
    if (!mountedRef.current) return;
    if (!AD_CONFIG.allowSampleFallback) {
      skipCoinClaimRef.current = true;
      setShowsCoinReward(false);
    }
    startFallbackPlayer();
  };

  const handleUseVideoFallback = () => {
    if (hasFinishedRef.current || isClaiming) return;
    if (!AD_CONFIG.allowSampleFallback) {
      skipCoinClaimRef.current = true;
      setShowsCoinReward(false);
    }
    startFallbackPlayer();
  };

  // Anti-tamper: pause if user switches browser tabs (only applies to fallback video player)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (isLiveWatching) return;
      if (document.hidden) {
        setIsPausedDueToBlur(true);
        if (videoRef.current) videoRef.current.pause();
      } else {
        setIsPausedDueToBlur(false);
        if (videoRef.current) videoRef.current.play().catch(() => {});
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isLiveWatching]);

  // Start watch session on mount
  useEffect(() => {
    mountedRef.current = true;
    elapsedRef.current = 0;
    hasFinishedRef.current = false;
    skipCoinClaimRef.current = false;

    const runAdFlow = async () => {
      try {
        // 1. Call server first to initiate ad watch session token before triggering live ads
        const startPromise = fetch("/api/ads/watch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "start", tier: "STANDARD", forGame: true }),
        }).then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(data.message || "Unable to start ad session.");
          }
          if (!mountedRef.current) return;
          if (data.sessionToken) {
            sessionTokenRef.current = data.sessionToken;
          }
          if (typeof data.rewardEligible === "boolean") {
            rewardEligibleRef.current = data.rewardEligible;
            setShowsCoinReward(data.rewardEligible && !skipCoinClaimRef.current);
          }
        });

        startPromiseRef.current = startPromise;
        await startPromise;
      } catch (err: any) {
        if (!mountedRef.current) return;
        setIsLiveWatching(false);
        setGateError(err?.message || "Unable to start sponsor ad session.");
        return;
      }

      if (!mountedRef.current) return;

      // 2. Trigger Live Ad Network (Monetag / AdSense H5 / Adsterra) if active;
      // prompt for click-to-open if browser blocked a popup, or fall back to built-in player.
      if (hasLiveAdNetwork(AD_CONFIG.network)) {
        setIsLiveWatching(true);
        try {
          const result = await triggerLiveAdWithMinWaitResult();
          if (!mountedRef.current) return;
          if (result.completed) {
            finishAdAndUnlock(true);
            return;
          }
          if (result.popupBlocked) {
            setIsLiveWatching(false);
            setPopupBlocked(true);
            return;
          }
        } catch {
          // Fall through to fallback
        }
        if (!mountedRef.current) return;
        if (!AD_CONFIG.allowSampleFallback) {
          skipCoinClaimRef.current = true;
          setShowsCoinReward(false);
        }
        startFallbackPlayer();
      } else {
        startFallbackPlayer();
      }
    };

    runAdFlow();

    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [finishAdAndUnlock, startFallbackPlayer]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-[#0F172A] border border-slate-700/80 rounded-3xl overflow-hidden max-w-md w-full shadow-2xl flex flex-col text-white">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xl">{gameIcon}</span>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <span>Unlocking {gameTitle}</span>
                {showsCoinReward ? (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    +{AD_CONFIG.rewardCoinsPerAd} Coin{AD_CONFIG.rewardCoinsPerAd === 1 ? "" : "s"} Bonus
                  </span>
                ) : (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
                    Free Play Unlock
                  </span>
                )}
              </h3>
              <p className="text-[11px] text-slate-400">
                Sponsor message &bull; Game starts when ad finishes
              </p>
            </div>
          </div>

          <button
            onClick={onCancel}
            className="w-7 h-7 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition cursor-pointer text-xs"
            title="Cancel"
          >
            ✕
          </button>
        </div>

        {/* Video Player Arena */}
        <div className="relative aspect-video bg-black flex items-center justify-center overflow-hidden">
          <video
            ref={videoRef}
            src={activeAd.videoSrc}
            playsInline
            muted={isMuted}
            onEnded={() => finishAdAndUnlock(false)}
            className="w-full h-full object-cover"
          />

          {/* Sound Mute Toggle */}
          <button
            onClick={() => {
              if (videoRef.current) {
                videoRef.current.muted = !isMuted;
                setIsMuted(!isMuted);
              }
            }}
            className="absolute top-3 right-3 p-2 rounded-xl bg-black/60 hover:bg-black/80 backdrop-blur-sm text-white/90 border border-white/20 transition cursor-pointer z-10"
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {/* Live Sponsor Ad Active Overlay */}
          {isLiveWatching && !gateError && !isClaiming && (
            <div className="absolute inset-0 bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 text-center z-20">
              <Loader2 className="w-8 h-8 text-emerald-400 animate-spin mb-2" />
              <p className="text-sm font-bold text-white">Sponsor Ad Active...</p>
              <p className="text-xs text-slate-300 mt-1 max-w-xs">
                Complete the sponsor ad, or keep the opened sponsor tab open for 10 seconds to unlock {gameTitle}.
              </p>
            </div>
          )}

          {/* Popup Blocked Click-to-Open Overlay */}
          {popupBlocked && !isLiveWatching && !gateError && !isClaiming && (
            <div className="absolute inset-0 bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 text-center z-20">
              <p className="text-sm font-bold text-white">Open Sponsor Ad to Unlock</p>
              <p className="text-xs text-slate-300 mt-1 max-w-xs">
                Your browser blocked the automatic sponsor tab. Click below and keep it open for 10 seconds.
              </p>
              <div className="mt-3 flex flex-col gap-2 w-full max-w-xs">
                <button
                  type="button"
                  onClick={handleManualAdsterraClick}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-xs font-bold text-white transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Open Sponsor Ad (10s)</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleUseVideoFallback}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-300 transition cursor-pointer"
                >
                  Use Video Unlock Instead
                </button>
              </div>
            </div>
          )}

          {/* Error Overlay */}
          {gateError && (
            <div className="absolute inset-0 bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 text-center z-30">
              <span className="text-2xl mb-1">⚠️</span>
              <p className="text-sm font-bold text-rose-400">Unable to Start Ad</p>
              <p className="text-xs text-slate-300 mt-1 max-w-xs">{gateError}</p>
              <button
                onClick={onCancel}
                className="mt-3 px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition cursor-pointer"
              >
                Close
              </button>
            </div>
          )}

          {/* Tab Inactive Warning Overlay */}
          {isPausedDueToBlur && !isLiveWatching && !popupBlocked && !gateError && (
            <div className="absolute inset-0 bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-4 text-center z-20">
              <span className="text-2xl mb-1">⚠️</span>
              <p className="text-sm font-bold text-amber-400">Playback Paused</p>
              <p className="text-xs text-slate-300 mt-1">
                Please return to this tab to resume the sponsor ad and unlock your game.
              </p>
            </div>
          )}

          {/* Claiming Overlay */}
          {isClaiming && (
            <div className="absolute inset-0 bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 text-center z-20">
              <Loader2 className="w-8 h-8 text-blue-400 animate-spin mb-2" />
              <p className="text-sm font-bold text-white">Crediting Bonus &amp; Starting Game...</p>
            </div>
          )}

          {/* Live Timer Pill */}
          {!isLiveWatching && !popupBlocked && !gateError && (
            <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-black/75 backdrop-blur-sm text-xs font-mono font-bold text-white border border-white/20 flex items-center gap-1.5 z-10">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Ad ends in {secondsLeft}s</span>
            </div>
          )}

          {/* Progress Bar */}
          {!isLiveWatching && !popupBlocked && !gateError && (
            <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-white/20 overflow-hidden z-10">
              <div
                className="h-full bg-linear-to-r from-blue-500 via-indigo-500 to-emerald-400 transition-all duration-300 ease-linear"
                style={{ width: `${progress}%` }}
              />
            </div>
          )}
        </div>

        {/* Sponsor Footer info */}
        <div className="p-4 bg-slate-900 flex items-center justify-between text-xs">
          <div>
            <p className="font-bold text-white text-xs">{activeAd.title}</p>
            <p
              className="text-[11px] text-slate-400 mt-0.5"
              dangerouslySetInnerHTML={{ __html: activeAd.sponsor }}
            />
          </div>

          {showsCoinReward ? (
            <div className="flex items-center gap-1 text-[11px] text-emerald-400 font-semibold bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-xl">
              <Sparkles className="w-3.5 h-3.5" />
              <span>+{AD_CONFIG.rewardCoinsPerAd} Coin{AD_CONFIG.rewardCoinsPerAd === 1 ? "" : "s"} reward</span>
            </div>
          ) : (
            <div className="flex items-center gap-1 text-[11px] text-blue-300 font-semibold bg-blue-500/10 border border-blue-500/20 px-2.5 py-1 rounded-xl">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Game Unlock Only</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function GameAdGateModal(props: GameAdGateModalProps) {
  if (!props.isOpen) return null;
  return <GameAdGateModalContent {...props} />;
}
