import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { assertNoVpn } from "@/lib/fraud";
import { rateLimitAsync, rateLimitExceededResponse } from "@/lib/rate-limit";
import {
  DAILY_WATCH_RATE_CONFIG,
  buildBatchReferenceId,
  getUtcDateKey,
  signWatchRateAdToken,
  validateBatchTokens,
} from "@/lib/daily-watch-rate";

async function countCompletedBatchesToday(userId: string, utcDate: string): Promise<number> {
  const wallet = await prisma.wallet.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!wallet) return 0;

  const prefix = `DAILY-RATE-${userId}-${utcDate}-B`;
  return prisma.walletTransaction.count({
    where: {
      walletId: wallet.id,
      referenceId: { startsWith: prefix },
    },
  });
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const userId = (session.user as any).id as string;
    const utcDate = getUtcDateKey();
    const batchesCompleted = await countCompletedBatchesToday(userId, utcDate);

    return NextResponse.json({
      utcDate,
      batchesCompleted,
      maxDailyBatches: DAILY_WATCH_RATE_CONFIG.maxDailyBatches,
      adsPerBatch: DAILY_WATCH_RATE_CONFIG.adsPerBatch,
      adsCompleted: batchesCompleted * DAILY_WATCH_RATE_CONFIG.adsPerBatch,
      maxDailyAds: DAILY_WATCH_RATE_CONFIG.maxDailyAds,
      coinsPerBatch: DAILY_WATCH_RATE_CONFIG.coinsPerBatch,
      ticketsPerBatch: DAILY_WATCH_RATE_CONFIG.ticketsPerBatch,
      remainingBatches: Math.max(0, DAILY_WATCH_RATE_CONFIG.maxDailyBatches - batchesCompleted),
    });
  } catch (error: any) {
    console.error("[Daily Watch & Rate GET] Error:", error?.message);
    return NextResponse.json({ message: "Failed to load daily task status." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const userId = (session.user as any).id as string;

    const vpnCheck = await assertNoVpn(req, "daily-watch-rate");
    if (!vpnCheck.allowed) {
      return vpnCheck.errorResponse!;
    }

    const body = await req.json().catch(() => ({}));
    const action = body.action;
    const utcDate = getUtcDateKey();

    if (action === "start_ad") {
      const limit = await rateLimitAsync(`watch_rate_start:${userId}`, 30, 60 * 1000);
      if (!limit.success) {
        return rateLimitExceededResponse(limit);
      }

      const adIndex = Number(body.adIndex);
      if (
        !Number.isInteger(adIndex) ||
        adIndex < 1 ||
        adIndex > DAILY_WATCH_RATE_CONFIG.adsPerBatch
      ) {
        return NextResponse.json({ message: "Invalid ad step." }, { status: 400 });
      }

      const batchesCompleted = await countCompletedBatchesToday(userId, utcDate);
      if (batchesCompleted >= DAILY_WATCH_RATE_CONFIG.maxDailyBatches) {
        return NextResponse.json(
          { message: "Daily Watch & Rate limit reached (20/20 ads). Resets at midnight UTC." },
          { status: 429 }
        );
      }

      const batchNumber = batchesCompleted + 1;
      const adToken = signWatchRateAdToken({
        userId,
        utcDate,
        batchNumber,
        adIndex,
        startedAt: Date.now(),
        nonce: crypto.randomBytes(12).toString("hex"),
      });

      return NextResponse.json({
        adToken,
        batchNumber,
        adIndex,
        utcDate,
        fallbackAdSeconds: DAILY_WATCH_RATE_CONFIG.fallbackAdSeconds,
      });
    }

    if (action === "complete_batch") {
      const limit = await rateLimitAsync(`watch_rate_claim:${userId}`, 10, 60 * 1000);
      if (!limit.success) {
        return rateLimitExceededResponse(limit);
      }

      const rating = Number(body.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return NextResponse.json(
          { message: "Please select a star rating between 1 and 5." },
          { status: 400 }
        );
      }

      const wallet = await prisma.wallet.findUnique({
        where: { userId },
        select: { id: true },
      });
      if (!wallet) {
        return NextResponse.json({ message: "Wallet not found." }, { status: 404 });
      }

      const prefix = `DAILY-RATE-${userId}-${utcDate}-B`;
      const batchesCompleted = await prisma.walletTransaction.count({
        where: {
          walletId: wallet.id,
          referenceId: { startsWith: prefix },
        },
      });

      if (batchesCompleted >= DAILY_WATCH_RATE_CONFIG.maxDailyBatches) {
        return NextResponse.json(
          { message: "You already completed all 4 daily batches (20/20 ads). Resets at midnight UTC." },
          { status: 429 }
        );
      }

      const batchNumber = batchesCompleted + 1;
      const validation = validateBatchTokens({
        tokens: body.tokens,
        userId,
        utcDate,
        expectedBatchNumber: batchNumber,
      });
      if (!validation.ok) {
        return NextResponse.json({ message: validation.message }, { status: 400 });
      }

      const referenceId = buildBatchReferenceId(userId, utcDate, batchNumber);
      const coinsEarned = DAILY_WATCH_RATE_CONFIG.coinsPerBatch;
      const ticketsEarned = DAILY_WATCH_RATE_CONFIG.ticketsPerBatch;

      const result = await prisma.$transaction(
        async (tx) => {
          const updatedWallet = await tx.wallet.update({
            where: { id: wallet.id },
            data: {
              availableCoins: { increment: coinsEarned },
              lifetimeEarnedCoins: { increment: coinsEarned },
            },
          });

          const updatedUser = await tx.user.update({
            where: { id: userId },
            data: {
              tickets: { increment: ticketsEarned },
            },
            select: { tickets: true },
          });

          await tx.walletTransaction.create({
            data: {
              walletId: wallet.id,
              type: "VIDEO_AD_REWARD",
              coins: coinsEarned,
              status: "APPROVED",
              provider: "daily_watch_rate",
              description: `Daily Watch & Rate Batch ${batchNumber}/${DAILY_WATCH_RATE_CONFIG.maxDailyBatches} (+${coinsEarned} Coins, +${ticketsEarned} Ticket)`,
              referenceId,
            },
          });

          await tx.auditLog.create({
            data: {
              userId,
              action: "DAILY_VIDEO_RATE_BATCH",
              details: JSON.stringify({
                utcDate,
                batchNumber,
                adsCount: DAILY_WATCH_RATE_CONFIG.adsPerBatch,
                rating,
                coinsEarned,
                ticketsEarned,
              }),
            },
          });

          return {
            newBalance: updatedWallet.availableCoins,
            newTickets: updatedUser.tickets,
          };
        },
        { maxWait: 15000, timeout: 30000 }
      );

      return NextResponse.json({
        message: `Batch ${batchNumber}/${DAILY_WATCH_RATE_CONFIG.maxDailyBatches} complete! +${coinsEarned} Coins and +${ticketsEarned} Raffle Ticket added.`,
        coinsEarned,
        ticketsEarned,
        newBalance: result.newBalance,
        newTickets: result.newTickets,
        batchesCompleted: batchNumber,
        adsCompleted: batchNumber * DAILY_WATCH_RATE_CONFIG.adsPerBatch,
        remainingBatches: Math.max(0, DAILY_WATCH_RATE_CONFIG.maxDailyBatches - batchNumber),
      });
    }

    return NextResponse.json({ message: "Invalid action." }, { status: 400 });
  } catch (error: any) {
    console.error("[Daily Watch & Rate POST] Error:", error?.message);
    if (error?.code === "P2002") {
      return NextResponse.json(
        { message: "This daily batch has already been claimed." },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { message: error?.message || "Failed to process Daily Watch & Rate task." },
      { status: 500 }
    );
  }
}
