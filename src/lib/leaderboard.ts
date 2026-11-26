/**
 * Leaderboard & Daily Bonus Race Utilities
 */

import { LEADERBOARD_PRIZES, LeaderboardPrize } from "@/app/api/leaderboard/route";

export interface TopEarnerCandidate {
  userId: string;
  walletId: string;
  name?: string;
  coinsEarned: number;
}

export interface AwardedLeaderboardWinner {
  userId: string;
  walletId: string;
  name?: string;
  rank: number;
  coinsEarned: number;
  bonusCoins: number;
  badge: string;
}

/**
 * Returns the exact UTC start and end bounds for yesterday's 24-hour day.
 */
export function getPreviousDayUTCRange(referenceDate = new Date()): {
  start: Date;
  end: Date;
  dateString: string;
} {
  const year = referenceDate.getUTCFullYear();
  const month = referenceDate.getUTCMonth();
  const day = referenceDate.getUTCDate();

  // Start of yesterday: UTC 00:00:00.000
  const start = new Date(Date.UTC(year, month, day - 1, 0, 0, 0, 0));
  // End of yesterday: UTC 23:59:59.999
  const end = new Date(Date.UTC(year, month, day - 1, 23, 59, 59, 999));

  const dateString = start.toISOString().split("T")[0]; // YYYY-MM-DD
  return { start, end, dateString };
}

/**
 * Assigns tiered prizes to top earners (ranks 1 to 10).
 */
export function assignLeaderboardPrizes(
  earners: TopEarnerCandidate[],
  prizes: LeaderboardPrize[] = LEADERBOARD_PRIZES
): AwardedLeaderboardWinner[] {
  const eligible = earners.filter((e) => e.coinsEarned > 0).slice(0, prizes.length);

  return eligible.map((earner, index) => {
    const prize = prizes[index];
    return {
      userId: earner.userId,
      walletId: earner.walletId,
      name: earner.name,
      rank: prize.rank,
      coinsEarned: earner.coinsEarned,
      bonusCoins: prize.bonusCoins,
      badge: prize.badge,
    };
  });
}
