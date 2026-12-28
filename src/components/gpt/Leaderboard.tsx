"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Trophy,
  Clock,
  Crown,
  Loader2,
  RefreshCw,
} from "lucide-react";

interface LeaderboardEntry {
  userId: string;
  rank: number;
  name: string;
  countryCode: string;
  coinsEarned: number;
  usdEarned: number;
  bonusCoins: number;
  badge: string;
  isCurrentUser: boolean;
}

interface CurrentUserStanding {
  rank: number | string;
  coinsEarned: number;
  coinsNeededForTopTen?: number;
  inTopTen: boolean;
}

interface LeaderboardResponse {
  period: "daily" | "weekly" | "alltime";
  resetAt: string;
  resetInMs: number;
  totalPrizePoolCoins: number;
  leaderboard: LeaderboardEntry[];
  currentUserStanding: CurrentUserStanding | null;
}

// Convert country code to flag emoji
function getCountryFlag(code?: string): string {
  if (!code || code.length !== 2) return "🌐";
  try {
    const codePoints = code
      .toUpperCase()
      .split("")
      .map((char) => 127397 + char.charCodeAt(0));
    return String.fromCodePoint(...codePoints);
  } catch {
    return "🌐";
  }
}

export function Leaderboard() {
  const [period, setPeriod] = useState<"daily" | "weekly" | "alltime">("daily");
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [countdown, setCountdown] = useState({ hours: 0, minutes: 0, seconds: 0 });

  const fetchLeaderboard = useCallback(async (selectedPeriod = period, showRefresh = false) => {
    try {
      if (showRefresh) setIsRefreshing(true);
      const res = await fetch(`/api/leaderboard?period=${selectedPeriod}`);
      if (res.ok) {
        const json: LeaderboardResponse = await res.json();
        setData(json);
      }
    } catch (err) {
      console.error("Failed to load leaderboard:", err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [period]);

  useEffect(() => {
    let ignore = false;
    fetch(`/api/leaderboard?period=${period}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json: LeaderboardResponse | null) => {
        if (!ignore && json) {
          setData(json);
        }
      })
      .catch((err) => {
        console.error("Failed to load leaderboard:", err);
      })
      .finally(() => {
        if (!ignore) setIsLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [period]);

  // Live countdown timer to next reset
  useEffect(() => {
    if (!data?.resetAt) return;

    const updateTimer = () => {
      const remainingMs = Math.max(0, new Date(data.resetAt).getTime() - Date.now());
      const totalSeconds = Math.floor(remainingMs / 1000);
      const hours = Math.floor(totalSeconds / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;
      setCountdown({ hours, minutes, seconds });
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [data?.resetAt]);

  // Listen to balance updates to refresh user position
  useEffect(() => {
    const handleUpdate = () => {
      fetchLeaderboard(period, false);
    };
    window.addEventListener("balance-updated", handleUpdate);
    return () => window.removeEventListener("balance-updated", handleUpdate);
  }, [period, fetchLeaderboard]);

  const topThree = data?.leaderboard.slice(0, 3) || [];
  const ranksFourToTen = data?.leaderboard.slice(3) || [];

  return (
    <div className="bg-white rounded-3xl border border-[#E2E8F0] p-5 sm:p-6 shadow-xs flex flex-col gap-6">
      {/* ── HEADER ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#F1F5F9]">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
              Daily Bonus Race
            </span>
            <div className="flex items-center gap-1 text-[11px] font-semibold text-[#64748B]">
              <Clock className="w-3 h-3 text-[#1769D2]" />
              <span>
                Resets in: {String(countdown.hours).padStart(2, "0")}:
                {String(countdown.minutes).padStart(2, "0")}:
                {String(countdown.seconds).padStart(2, "0")}
              </span>
            </div>
          </div>
          <h2 className="text-xl font-bold tracking-tight text-[#102A43] mt-1.5 flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-500 fill-amber-400" />
            Top Earners Leaderboard
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Top 10 daily earners share a bonus prize pool of{" "}
            {(data?.totalPrizePoolCoins ?? 1025).toLocaleString()} Coins ($
            {((data?.totalPrizePoolCoins ?? 1025) / 1000).toFixed(3).replace(/0$/, "")} USD).
          </p>
        </div>

        {/* Period Switcher & Refresh */}
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-[#F5F7FA] p-1 rounded-2xl border border-[#E2E8F0]">
            {(
              [
                { id: "daily", label: "Daily" },
                { id: "weekly", label: "Weekly" },
                { id: "alltime", label: "All-Time" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => setPeriod(t.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  period === t.id
                    ? "bg-[#1769D2] text-white shadow-xs"
                    : "text-[#64748B] hover:text-[#102A43]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => fetchLeaderboard(period, true)}
            className="w-8 h-8 rounded-xl border border-[#E2E8F0] hover:bg-[#F5F7FA] text-[#64748B] flex items-center justify-center transition-colors cursor-pointer"
            title="Refresh Leaderboard"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-[#1769D2]" : ""}`} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-[#94A3B8]">
          <Loader2 className="w-6 h-6 animate-spin text-[#1769D2]" />
          <span className="text-xs font-semibold">Loading standings…</span>
        </div>
      ) : (
        <>
          {/* ── TOP 3 PODIUM CARDS ── */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            {/* Rank 2 (Silver) */}
            {topThree[1] && (
              <div
                className={`order-2 sm:order-1 rounded-2xl p-4 border flex flex-col items-center text-center transition-all ${
                  topThree[1].isCurrentUser
                    ? "bg-indigo-50/60 border-indigo-300 ring-2 ring-indigo-400"
                    : "bg-[#F8FAFC] border-slate-200"
                }`}
              >
                <div className="w-10 h-10 rounded-full bg-slate-200 border-2 border-slate-300 flex items-center justify-center text-lg mb-2 shadow-xs">
                  🥈
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-xs">{getCountryFlag(topThree[1].countryCode)}</span>
                  <span className="text-xs font-bold text-[#102A43] truncate max-w-[110px]">
                    {topThree[1].name}
                  </span>
                </div>
                <div className="mt-1">
                  <span className="text-sm font-extrabold text-[#102A43]">
                    {topThree[1].coinsEarned.toLocaleString()}
                  </span>
                  <span className="text-[10px] font-semibold text-[#64748B] block">
                    ${topThree[1].usdEarned.toFixed(2)}
                  </span>
                </div>
                <span className="mt-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700">
                  Prize: +{topThree[1].bonusCoins} Coins
                </span>
              </div>
            )}

            {/* Rank 1 (Gold - Elevated) */}
            {topThree[0] && (
              <div
                className={`order-1 sm:order-2 rounded-2xl p-4 sm:-mt-2 border flex flex-col items-center text-center transition-all ${
                  topThree[0].isCurrentUser
                    ? "bg-amber-50 border-amber-400 ring-2 ring-amber-400 shadow-md shadow-amber-500/10"
                    : "bg-gradient-to-b from-amber-50/60 to-white border-amber-200 shadow-xs"
                }`}
              >
                <div className="relative mb-2">
                  <div className="w-12 h-12 rounded-full bg-amber-100 border-2 border-amber-400 flex items-center justify-center text-xl shadow-xs">
                    🥇
                  </div>
                  <Crown className="w-4 h-4 text-amber-500 fill-amber-400 absolute -top-2 left-1/2 -translate-x-1/2" />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-xs">{getCountryFlag(topThree[0].countryCode)}</span>
                  <span className="text-sm font-bold text-[#102A43] truncate max-w-[130px]">
                    {topThree[0].name}
                  </span>
                </div>
                <div className="mt-1">
                  <span className="text-base font-black text-[#102A43]">
                    {topThree[0].coinsEarned.toLocaleString()}
                  </span>
                  <span className="text-[11px] font-semibold text-amber-700 block">
                    ${topThree[0].usdEarned.toFixed(2)} earned
                  </span>
                </div>
                <span className="mt-2 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-400/30 text-amber-900 border border-amber-300">
                  Prize: +{topThree[0].bonusCoins} Coins
                </span>
              </div>
            )}

            {/* Rank 3 (Bronze) */}
            {topThree[2] && (
              <div
                className={`order-3 rounded-2xl p-4 border flex flex-col items-center text-center transition-all ${
                  topThree[2].isCurrentUser
                    ? "bg-indigo-50/60 border-indigo-300 ring-2 ring-indigo-400"
                    : "bg-[#F8FAFC] border-amber-100"
                }`}
              >
                <div className="w-10 h-10 rounded-full bg-amber-100/70 border-2 border-amber-200 flex items-center justify-center text-lg mb-2 shadow-xs">
                  🥉
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-xs">{getCountryFlag(topThree[2].countryCode)}</span>
                  <span className="text-xs font-bold text-[#102A43] truncate max-w-[110px]">
                    {topThree[2].name}
                  </span>
                </div>
                <div className="mt-1">
                  <span className="text-sm font-extrabold text-[#102A43]">
                    {topThree[2].coinsEarned.toLocaleString()}
                  </span>
                  <span className="text-[10px] font-semibold text-[#64748B] block">
                    ${topThree[2].usdEarned.toFixed(2)}
                  </span>
                </div>
                <span className="mt-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                  Prize: +{topThree[2].bonusCoins} Coins
                </span>
              </div>
            )}
          </div>

          {/* ── RANKS 4 TO 10 LIST ── */}
          <div className="bg-[#F8FAFC] rounded-2xl border border-[#E2E8F0] overflow-hidden divide-y divide-[#E2E8F0]">
            {ranksFourToTen.map((earner) => (
              <div
                key={earner.userId}
                className={`flex items-center justify-between px-4 py-3 transition-colors ${
                  earner.isCurrentUser ? "bg-indigo-50/80 font-bold" : "hover:bg-white"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="w-6 text-center text-xs font-bold text-[#64748B]">
                    #{earner.rank}
                  </span>
                  <span className="text-sm">{getCountryFlag(earner.countryCode)}</span>
                  <div>
                    <span className="text-xs font-bold text-[#102A43] flex items-center gap-1.5">
                      {earner.name}
                      {earner.isCurrentUser && (
                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded-full bg-[#1769D2] text-white">
                          You
                        </span>
                      )}
                    </span>
                    <span className="text-[10px] text-[#64748B]">
                      ${earner.usdEarned.toFixed(2)} USD
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-xs font-bold text-[#102A43] block">
                      {earner.coinsEarned.toLocaleString()} Coins
                    </span>
                    <span className="text-[10px] font-semibold text-emerald-600 block">
                      +{earner.bonusCoins} Bonus
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* ── CURRENT USER STANDING BANNER ── */}
          {data?.currentUserStanding && (
            <div className="p-4 rounded-2xl bg-[#EAF3FF] border border-[#BFDBFE] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#1769D2] text-white flex items-center justify-center font-bold text-xs shadow-xs">
                  {data.currentUserStanding.inTopTen
                    ? `#${data.currentUserStanding.rank}`
                    : "🎯"}
                </div>
                <div>
                  <h4 className="text-xs font-bold text-[#102A43]">
                    {data.currentUserStanding.inTopTen
                      ? `You are currently Rank #${data.currentUserStanding.rank}!`
                      : "You're outside the Top 10"}
                  </h4>
                  <p className="text-[11px] text-[#64748B] mt-0.5">
                    {data.currentUserStanding.inTopTen
                      ? `Keep earning to hold your position before the daily reset!`
                      : `Earn ${data.currentUserStanding.coinsNeededForTopTen?.toLocaleString()} more coins today to enter the prize pool!`}
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0">
                <span className="text-xs font-extrabold text-[#1769D2] block">
                  {data.currentUserStanding.coinsEarned.toLocaleString()} Coins
                </span>
                <span className="text-[10px] font-medium text-[#64748B]">
                  Your {period} total
                </span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
