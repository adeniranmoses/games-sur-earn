import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { selectRaffleWinners, RAFFLE_PRIZES } from "@/lib/raffle";
import { createNotification } from "@/lib/notifications";

export async function GET(req: NextRequest) {
  return handleRaffleDraw(req);
}

export async function POST(req: NextRequest) {
  return handleRaffleDraw(req);
}

async function handleRaffleDraw(req: NextRequest) {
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

    // 2. Fetch all candidates with active tickets
    const candidates = await prisma.user.findMany({
      where: {
        tickets: { gt: 0 },
        accountStatus: "ACTIVE",
      },
      select: {
        id: true,
        name: true,
        tickets: true,
        wallet: {
          select: { id: true },
        },
      },
    });

    if (candidates.length === 0) {
      return NextResponse.json({
        success: true,
        message: "No eligible users with tickets found. Raffle skipped.",
        winners: [],
      });
    }

    // 3. Run ticket-weighted selection algorithm
    const winners = selectRaffleWinners(candidates, RAFFLE_PRIZES);
    const roundId = `draw_${Date.now()}`;

    // 4. Atomically credit wallets, create ledger transactions, and reset tickets
    await prisma.$transaction(async (tx) => {
      for (const winner of winners) {
        const candidateRecord = candidates.find((c) => c.id === winner.userId);
        if (!candidateRecord?.wallet) continue;

        // Credit coins to user wallet
        await tx.wallet.update({
          where: { id: candidateRecord.wallet.id },
          data: {
            availableCoins: { increment: winner.coins },
            lifetimeEarnedCoins: { increment: winner.coins },
          },
        });

        // Record official ledger transaction
        await tx.walletTransaction.create({
          data: {
            walletId: candidateRecord.wallet.id,
            type: "ADMIN_CREDIT",
            coins: winner.coins,
            status: "APPROVED",
            description: `Monthly Community Raffle Prize: ${winner.place}`,
            provider: "community_raffle",
            referenceId: `raffle_${roundId}_${winner.userId}`,
          },
        });

        // Notify the winner in their bell dropdown
        await createNotification(tx, winner.userId, {
          type: "RAFFLE_WIN",
          title: `🎉 You won a Raffle Prize!`,
          message: `Congratulations! You claimed ${winner.coins.toLocaleString()} Coins ($${(winner.coins / 1000).toFixed(0)}) as ${winner.place} in the monthly Community Raffle.`,
          icon: "🏆",
          metadata: { coins: winner.coins, place: winner.place, roundId },
        });
      }

      // Reset tickets for all users to 0 for the upcoming monthly cycle
      await tx.user.updateMany({
        where: { tickets: { gt: 0 } },
        data: { tickets: 0 },
      });

      // Record audit log for transparency and admin verification
      await tx.auditLog.create({
        data: {
          action: "RAFFLE_DRAW_COMPLETED",
          details: JSON.stringify({
            roundId,
            totalCandidates: candidates.length,
            winnersCount: winners.length,
            winnersSummary: winners.map((w) => ({
              userId: w.userId,
              name: w.name,
              place: w.place,
              coins: w.coins,
              ticketsHeld: w.ticketsHeld,
            })),
            executedAt: new Date().toISOString(),
          }),
        },
      });
    }, {
      maxWait: 15000,
      timeout: 30000,
    });

    return NextResponse.json({
      success: true,
      message: `Successfully executed monthly raffle draw. Awarded ${winners.length} winners.`,
      roundId,
      winners,
    });
  } catch (error: any) {
    console.error("[CRON RAFFLE-DRAW] Error executing draw:", error);
    return NextResponse.json(
      { message: "Internal server error executing raffle draw", error: error.message },
      { status: 500 }
    );
  }
}
