/**
 * Leaderboard & Daily Bonus Race Utilities
 */

import type { Prisma } from "@prisma/client";

export interface LeaderboardPrize {
  rank: number;
  bonusCoins: number;
  badge: string;
}

export const LEADERBOARD_PRIZES: LeaderboardPrize[] = [
  { rank: 1, bonusCoins: 500, badge: "🥇 1st Place" },
  { rank: 2, bonusCoins: 250, badge: "🥈 2nd Place" },
  { rank: 3, bonusCoins: 100, badge: "🥉 3rd Place" },
  { rank: 4, bonusCoins: 25,  badge: "🎖️ Top 10" },
  { rank: 5, bonusCoins: 25,  badge: "🎖️ Top 10" },
  { rank: 6, bonusCoins: 25,  badge: "🎖️ Top 10" },
  { rank: 7, bonusCoins: 25,  badge: "🎖️ Top 10" },
  { rank: 8, bonusCoins: 25,  badge: "🎖️ Top 10" },
  { rank: 9, bonusCoins: 25,  badge: "🎖️ Top 10" },
  { rank: 10, bonusCoins: 25, badge: "🎖️ Top 10" },
];

/**
 * Shared Prisma filter for leaderboard-eligible earning transactions.
 * Excludes Coin Flip wagers (provider="arcade_coinflip") to prevent wager-farming
 * the daily bonus race, and only counts ACTIVE user accounts.
 */
export function buildLeaderboardTxWhere(
  start: Date,
  end?: Date
): Prisma.WalletTransactionWhereInput {
  return {
    status: "APPROVED",
    coins: { gt: 0 },
    type: {
      in: ["OFFER_REWARD", "SURVEY_REWARD", "REFERRAL_REWARD", "VIDEO_AD_REWARD"],
    },
    OR: [
      { provider: null },
      { provider: { not: "arcade_coinflip" } },
    ],
    wallet: {
      user: {
        accountStatus: "ACTIVE",
      },
    },
    createdAt: end ? { gte: start, lte: end } : { gte: start },
  };
}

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
