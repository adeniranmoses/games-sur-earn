"use client";

import React, { useState, useEffect, useRef } from "react";
import { Loader2, Sparkles, Gem } from "lucide-react";
import { MAX_TREASURE_PLAYS_PER_DAY, TREASURE_CHEST_COUNT, type TreasurePrize } from "@/lib/games";
import { GameAdGateModal } from "./GameAdGateModal";
import { AD_CONFIG } from "@/lib/ads-config";

export function TreasureRushGame() {
  const [remainingPlays, setRemainingPlays] = useState<number>(MAX_TREASURE_PLAYS_PER_DAY);
  const [maxPlays, setMaxPlays] = useState<number>(MAX_TREASURE_PLAYS_PER_DAY);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const [isPicking, setIsPicking] = useState<boolean>(false);
  const [pickedIndex, setPickedIndex] = useState<number | null>(null);
  const [board, setBoard] = useState<TreasurePrize[] | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showAdModal, setShowAdModal] = useState<boolean>(false);

  const pickingRef = useRef(false);

  useEffect(() => {
    fetch("/api/games/treasure")
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.remainingPlays === "number") {
          setRemainingPlays(data.remainingPlays);
          setMaxPlays(data.maxPlays || MAX_TREASURE_PLAYS_PER_DAY);
        }
      })
      .catch(() => {});
  }, []);

  const onStartClick = () => {
    if (isStarting || remainingPlays <= 0) return;
    if (AD_CONFIG.enabledForGames) {
      setShowAdModal(true);
    } else {
      startRound();
    }
  };

  const startRound = async (adPassToken?: string) => {
    if (isStarting || remainingPlays <= 0) return;
    pickingRef.current = false;
    setIsStarting(true);
    setSessionToken(null);
    setPickedIndex(null);
    setBoard(null);
    setStatusMessage(null);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/games/treasure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start", adPassToken }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setErrorMsg(data.message || "Failed to unlock Treasure Rush.");
        if (typeof data.remainingPlays === "number") {
          setRemainingPlays(data.remainingPlays);
        }
        return;
      }

      setSessionToken(data.sessionToken);
      setRemainingPlays(data.remainingPlays);
    } catch {
      setErrorMsg("Connection error starting Treasure Rush.");
    } finally {
      setIsStarting(false);
    }
  };

  const handlePickChest = async (index: number) => {
    if (!sessionToken || board || isPicking || pickingRef.current) return;
    pickingRef.current = true;
    setIsPicking(true);
    setPickedIndex(index);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/games/treasure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "pick",
          sessionToken,
          chestIndex: index,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setPickedIndex(null);
        setErrorMsg(data.message || "Could not open chest. Please try again.");
        pickingRef.current = false;
        return;
      }

      setBoard(data.board);
      setSessionToken(null);
      setRemainingPlays(data.remainingPlays);
      setStatusMessage(data.message);

      if (data.prize.rewardType === "COINS") {
        window.dispatchEvent(
          new CustomEvent("balance-updated", {
            detail: { newCoins: data.newCoins, coinsDelta: data.prize.amount },
          })
        );
      } else {
        window.dispatchEvent(
          new CustomEvent("balance-updated", {
            detail: { newTickets: data.newTickets, ticketsDelta: data.prize.amount },
          })
        );
      }
    } catch {
      setPickedIndex(null);
      setErrorMsg("Network error opening chest. Please try again.");
      pickingRef.current = false;
    } finally {
      setIsPicking(false);
    }
  };

  const isRoundActive = Boolean(sessionToken) && !board;

  return (
    <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-6 shadow-xs flex flex-col items-center">
      {/* Header */}
      <div className="w-full flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
            <Gem className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-[#102A43] text-sm sm:text-base">
              Treasure Rush
            </h3>
            <p className="text-[11px] text-[#64748B]">
              Pick 1 of 9 golden chests to win up to 140 Coins!
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-[#F5F7FA] border border-[#E2E8F0] px-3 py-1 rounded-full text-xs font-semibold text-[#102A43]">
          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
          <span>{remainingPlays}/{maxPlays} left</span>
        </div>
      </div>

      {/* Chest Grid */}
      <div className="w-full max-w-[340px] grid grid-cols-3 gap-2.5 p-3 rounded-2xl bg-linear-to-br from-slate-900 via-indigo-950 to-slate-900 border-2 border-amber-400/70 shadow-md">
        {Array.from({ length: TREASURE_CHEST_COUNT }, (_, idx) => {
          const revealedPrize = board?.[idx];
          const isPicked = pickedIndex === idx;
          const isOpeningThis = isPicking && isPicked;

          return (
            <button
              key={idx}
              type="button"
              onClick={() => handlePickChest(idx)}
              disabled={!isRoundActive || isPicking}
              className={`aspect-square rounded-xl border flex flex-col items-center justify-center text-center p-1.5 transition-all select-none ${
                revealedPrize
                  ? isPicked
                    ? "bg-amber-400/20 border-amber-300 text-white scale-105 shadow-lg shadow-amber-500/20"
                    : "bg-slate-800/70 border-slate-700 text-slate-300 opacity-65"
                  : isRoundActive
                  ? "bg-linear-to-b from-amber-500 to-amber-700 border-amber-300 text-amber-950 hover:scale-105 active:scale-95 shadow-sm cursor-pointer"
                  : "bg-slate-800/80 border-slate-700 text-slate-400 cursor-not-allowed"
              }`}
              aria-label={`Treasure chest ${idx + 1}`}
            >
              {isOpeningThis ? (
                <Loader2 className="w-6 h-6 animate-spin text-white" />
              ) : revealedPrize ? (
                <>
                  <span className="text-2xl leading-none">{revealedPrize.symbol}</span>
                  <span className="text-[10px] font-bold mt-1 leading-tight">
                    {revealedPrize.rewardType === "COINS"
                      ? `+${revealedPrize.amount}`
                      : `${revealedPrize.amount} Tix`}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-2xl leading-none">
                    {isRoundActive ? "🎁" : "🔒"}
                  </span>
                  <span className="text-[10px] font-extrabold mt-1 opacity-85">
                    #{idx + 1}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>

      {/* Status & Action */}
      <div className="w-full max-w-[340px] mt-4 flex flex-col gap-2">
        {statusMessage && (
          <div className="w-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-3 py-2 rounded-xl text-center font-medium">
            {statusMessage}
          </div>
        )}

        {errorMsg && (
          <div className="w-full bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 rounded-xl text-center font-medium">
            {errorMsg}
          </div>
        )}

        {isRoundActive ? (
          <div className="w-full py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold text-center">
            Tap any glowing chest above to claim your treasure!
          </div>
        ) : (
          <button
            type="button"
            onClick={onStartClick}
            disabled={isStarting || remainingPlays <= 0}
            className="w-full h-11 rounded-xl bg-[#1769D2] hover:bg-[#1557B0] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition active:scale-95 cursor-pointer"
          >
            {isStarting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Unlocking Chests...</span>
              </>
            ) : remainingPlays <= 0 ? (
              <span>Daily Limit Reached ({maxPlays}/{maxPlays})</span>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>{board ? "Play Again" : "Unlock Treasure Rush"}</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Rewarded Ad Gate */}
      <GameAdGateModal
        isOpen={showAdModal}
        gameTitle="Treasure Rush"
        gameIcon="💎"
        onAdCompleted={(adPassToken) => {
          setShowAdModal(false);
          startRound(adPassToken);
        }}
        onCancel={() => setShowAdModal(false)}
      />
    </div>
  );
}
