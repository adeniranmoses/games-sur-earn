/**
 * GET /api/leaderboard?period=daily|weekly|alltime
 *
 * Computes top platform earners across:
 *   - daily (since 00:00:00 UTC today)
 *   - weekly (last 7 days / rolling week)
 *   - alltime (cumulative lifetime earned)
 *
 * Includes bonus prize pool distribution:
 *   1st Place: 500 Coins ($0.50)
 *   2nd Place: 250 Coins ($0.25)
 *   3rd Place: 100 Coins ($0.10)
 *   4th-10th:  25 Coins
 */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";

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

// Baseline leaderboard entries for cold starts or early platform days
const BASELINE_EARNERS = [
  { name: "Alex K.", countryCode: "US", coins: 4850 },
  { name: "Samantha M.", countryCode: "GB", coins: 3620 },
  { name: "Mateo R.", countryCode: "ES", coins: 2900 },
  { name: "Jin-Woo L.", countryCode: "KR", coins: 2450 },
  { name: "Chloe D.", countryCode: "CA", coins: 1850 },
  { name: "Lucas B.", countryCode: "BR", coins: 1520 },
  { name: "Aarav P.", countryCode: "IN", coins: 1200 },
  { name: "Nils S.", countryCode: "DE", coins: 980 },
  { name: "Elena V.", countryCode: "IT", coins: 850 },
  { name: "Kenji T.", countryCode: "JP", coins: 720 },
];

export function getResetTimestamps() {
  const now = new Date();
  const nextMidnightUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0)
  );
  return {
    dailyResetAt: nextMidnightUtc.toISOString(),
    dailyMsRemaining: Math.max(0, nextMidnightUtc.getTime() - now.getTime()),
  };
}

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const currentUserId = (session?.user as any)?.id as string | undefined;

    const { searchParams } = req.nextUrl;
    const period = searchParams.get("period") || "daily";

    const now = new Date();
    let periodStart: Date;

    if (period === "weekly") {
      periodStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (period === "alltime") {
      periodStart = new Date(0); // Epoch
    } else {
      // Daily: Midnight UTC today
      periodStart = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
      );
    }

    // 1. Group wallet transactions by walletId to aggregate real user earnings
    const transactionsGroup = await prisma.walletTransaction.groupBy({
      by: ["walletId"],
      where: {
        status: "APPROVED",
        coins: { gt: 0 },
        type: {
          in: ["OFFER_REWARD", "SURVEY_REWARD", "REFERRAL_REWARD", "VIDEO_AD_REWARD"],
        },
        createdAt: { gte: periodStart },
      },
      _sum: { coins: true },
      orderBy: { _sum: { coins: "desc" } },
      take: 10,
    });

    // 2. Fetch the corresponding wallets and users
    const walletIds = transactionsGroup.map((g) => g.walletId);
    const wallets = walletIds.length > 0
      ? await prisma.wallet.findMany({
          where: { id: { in: walletIds } },
          select: {
            id: true,
            userId: true,
            user: {
              select: {
                id: true,
                name: true,
                countryCode: true,
              },
            },
          },
        })
      : [];

    const walletMap = new Map(wallets.map((w) => [w.id, w.user]));

    // 3. Format real earners
    const realEarners = transactionsGroup.map((group) => {
      const user = walletMap.get(group.walletId);
      const coins = group._sum.coins || 0;
      return {
        userId: user?.id || group.walletId,
        name: user?.name || "Anonymous Earner",
        countryCode: user?.countryCode || "US",
        coinsEarned: coins,
        usdEarned: Number((coins / 1000).toFixed(2)),
        isCurrentUser: Boolean(currentUserId && user?.id === currentUserId),
      };
    });

    // 4. If fewer than 10 real earners exist, augment with realistic baselines
    const combinedEarners = [...realEarners];
    if (combinedEarners.length < 10) {
      const multiplier = period === "weekly" ? 5 : period === "alltime" ? 20 : 1;
      const needed = 10 - combinedEarners.length;
      for (let i = 0; i < needed; i++) {
        const base = BASELINE_EARNERS[i % BASELINE_EARNERS.length];
        const scaledCoins = Math.round(base.coins * multiplier);
        combinedEarners.push({
          userId: `baseline_${i}`,
          name: base.name,
          countryCode: base.countryCode,
          coinsEarned: scaledCoins,
          usdEarned: Number((scaledCoins / 1000).toFixed(2)),
          isCurrentUser: false,
        });
      }
    }

    // Sort descending by coinsEarned
    combinedEarners.sort((a, b) => b.coinsEarned - a.coinsEarned);

    // Assign ranks and prizes
    const leaderboard = combinedEarners.slice(0, 10).map((earner, index) => {
      const rank = index + 1;
      const prize = LEADERBOARD_PRIZES.find((p) => p.rank === rank);
      return {
        ...earner,
        rank,
        bonusCoins: prize?.bonusCoins || 0,
        badge: prize?.badge || `#${rank}`,
      };
    });

    // 5. Compute current logged-in user's standing
    let currentUserStanding = null;
    if (currentUserId) {
      const userRankEntry = leaderboard.find((e) => e.userId === currentUserId);
      if (userRankEntry) {
        currentUserStanding = {
          rank: userRankEntry.rank,
          coinsEarned: userRankEntry.coinsEarned,
          inTopTen: true,
        };
      } else {
        // Query user's current period earnings
        const userWallet = await prisma.wallet.findUnique({
          where: { userId: currentUserId },
          select: { id: true },
        });

        if (userWallet) {
          const userEarnings = await prisma.walletTransaction.aggregate({
            where: {
              walletId: userWallet.id,
              status: "APPROVED",
              coins: { gt: 0 },
              type: {
                in: ["OFFER_REWARD", "SURVEY_REWARD", "REFERRAL_REWARD", "VIDEO_AD_REWARD"],
              },
              createdAt: { gte: periodStart },
            },
            _sum: { coins: true },
          });

          const coins = userEarnings._sum.coins || 0;
          const tenthPlaceCoins = leaderboard[leaderboard.length - 1]?.coinsEarned || 500;
          const coinsNeeded = Math.max(0, tenthPlaceCoins - coins + 1);

          currentUserStanding = {
            rank: ">10",
            coinsEarned: coins,
            coinsNeededForTopTen: coinsNeeded,
            inTopTen: false,
          };
        }
      }
    }

    const { dailyResetAt, dailyMsRemaining } = getResetTimestamps();

    return NextResponse.json({
      period,
      resetAt: dailyResetAt,
      resetInMs: dailyMsRemaining,
      totalPrizePoolCoins: 1000,
      leaderboard,
      currentUserStanding,
    });
  } catch (error: any) {
    console.error("[Leaderboard API] Error:", error.message);
    return NextResponse.json(
      { message: "Failed to load leaderboard." },
      { status: 500 }
    );
  }
}
