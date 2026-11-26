import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getPreviousDayUTCRange,
  assignLeaderboardPrizes,
  TopEarnerCandidate,
} from "@/lib/leaderboard";
import { createNotification } from "@/lib/notifications";

export async function GET(req: NextRequest) {
  return handleLeaderboardPayout(req);
}

export async function POST(req: NextRequest) {
  return handleLeaderboardPayout(req);
}

async function handleLeaderboardPayout(req: NextRequest) {
  try {
    // 1. Verify Vercel Cron Authorization (fail closed in production)
    const authHeader = req.headers.get("authorization");
    const cronSecret = process.env.CRON_SECRET;

    if (!cronSecret) {
      if (process.env.NODE_ENV === "production") {
        return NextResponse.json(
          { message: "Server misconfiguration: CRON_SECRET is not set" },
          { status: 500 }
        );
      }
    } else if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json(
        { message: "Unauthorized: Invalid CRON_SECRET authorization header" },
        { status: 401 }
      );
    }

    // 2. Determine previous day's UTC range
    const { start, end, dateString } = getPreviousDayUTCRange();

    // 3. Aggregate earnings across valid earning activities for that day
    const groupedEarnings = await prisma.walletTransaction.groupBy({
      by: ["walletId"],
      where: {
        status: "APPROVED",
        coins: { gt: 0 },
        type: {
          in: ["OFFER_REWARD", "SURVEY_REWARD", "REFERRAL_REWARD", "VIDEO_AD_REWARD"],
        },
        createdAt: {
          gte: start,
          lte: end,
        },
      },
      _sum: { coins: true },
      orderBy: { _sum: { coins: "desc" } },
      take: 10,
    });

    if (groupedEarnings.length === 0) {
      return NextResponse.json({
        success: true,
        message: `No eligible earner transactions found for ${dateString}. Payout skipped.`,
        date: dateString,
        winners: [],
      });
    }

    // 4. Fetch associated users for these wallets
    const walletIds = groupedEarnings.map((g) => g.walletId);
    const wallets = await prisma.wallet.findMany({
      where: { id: { in: walletIds } },
      include: {
        user: {
          select: { id: true, name: true, accountStatus: true },
        },
      },
    });

    const candidates: TopEarnerCandidate[] = [];
    for (const group of groupedEarnings) {
      const w = wallets.find((item) => item.id === group.walletId);
      if (!w || !w.user || w.user.accountStatus !== "ACTIVE") continue;

      candidates.push({
        userId: w.user.id,
        walletId: w.id,
        name: w.user.name,
        coinsEarned: group._sum.coins ?? 0,
      });
    }

    // 5. Calculate tiered prize assignments
    const winners = assignLeaderboardPrizes(candidates);

    if (winners.length === 0) {
      return NextResponse.json({
        success: true,
        message: `No active users eligible for prizes on ${dateString}.`,
        date: dateString,
        winners: [],
      });
    }

    let totalCoinsAwarded = 0;
    const paidWinners: typeof winners = [];

    // 6. Atomically credit wallets and record ledger rows with idempotency
    await prisma.$transaction(async (tx) => {
      for (const winner of winners) {
        const referenceId = `leaderboard_${dateString}_rank_${winner.rank}_${winner.userId}`;

        // Check idempotency in case cron is re-executed
        const existingTx = await tx.walletTransaction.findUnique({
          where: { referenceId },
        });

        if (existingTx) {
          continue; // Already awarded
        }

        // Credit user wallet
        await tx.wallet.update({
          where: { id: winner.walletId },
          data: {
            availableCoins: { increment: winner.bonusCoins },
            lifetimeEarnedCoins: { increment: winner.bonusCoins },
          },
        });

        // Create official ledger transaction
        await tx.walletTransaction.create({
          data: {
            walletId: winner.walletId,
            type: "ADMIN_CREDIT",
            coins: winner.bonusCoins,
            status: "APPROVED",
            description: `Daily Top Earner Bonus: ${winner.badge} (${winner.bonusCoins} Coins)`,
            provider: "leaderboard_payout",
            referenceId,
          },
        });

        // Notify the winner in their bell dropdown
        await createNotification(tx, winner.userId, {
          type: "LEADERBOARD_PRIZE",
          title: `${winner.badge} Daily Earner Bonus!`,
          message: `You ranked #${winner.rank} on the daily leaderboard and earned ${winner.bonusCoins} bonus Coins for ${dateString}.`,
          icon: winner.rank === 1 ? "🥇" : winner.rank === 2 ? "🥈" : winner.rank === 3 ? "🥉" : "🎖️",
          metadata: { rank: winner.rank, bonusCoins: winner.bonusCoins, date: dateString },
        });

        totalCoinsAwarded += winner.bonusCoins;
        paidWinners.push(winner);
      }

      // Record audit log for platform reporting
      if (paidWinners.length > 0) {
        await tx.auditLog.create({
          data: {
            action: "LEADERBOARD_DAILY_PAYOUT_COMPLETED",
            details: JSON.stringify({
              date: dateString,
              paidCount: paidWinners.length,
              totalCoinsAwarded,
              winners: paidWinners.map((w) => ({
                rank: w.rank,
                userId: w.userId,
                name: w.name,
                coinsEarned: w.coinsEarned,
                bonusCoins: w.bonusCoins,
              })),
            }),
          },
        });
      }
    });

    return NextResponse.json({
      success: true,
      date: dateString,
      paidCount: paidWinners.length,
      totalCoinsAwarded,
      winners: paidWinners,
    });
  } catch (error: any) {
    console.error("[Leaderboard Payout Cron] Error:", error.message);
    return NextResponse.json(
      { message: "Internal server error processing leaderboard payout", error: error.message },
      { status: 500 }
    );
  }
}
