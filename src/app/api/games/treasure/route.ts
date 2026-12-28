import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { rateLimitAsync, rateLimitExceededResponse } from "@/lib/rate-limit";
import { assertNoVpn } from "@/lib/fraud";
import { isGameAdGateEnabled, verifyAndConsumeGamePassTokenPersistent } from "@/lib/ad-gate";
import {
  MAX_TREASURE_PLAYS_PER_DAY,
  TREASURE_CHEST_COUNT,
  generateTreasureBoard,
  selectWeightedTreasurePrize,
  signTreasureSession,
  verifyTreasureSession,
} from "@/lib/games";
import crypto from "crypto";

function getTodayStartUTC(): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function getSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("NEXTAUTH_SECRET is required in production for secure token signing.");
    }
    return "dev_treasure_fallback_secret_not_for_prod";
  }
  return secret;
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const userId = (session.user as any).id as string;
  const todayStart = getTodayStartUTC();

  const count = await prisma.walletTransaction.count({
    where: {
      wallet: { userId },
      type: "OFFER_REWARD",
      referenceId: { startsWith: `TREASURE-${userId}-` },
      createdAt: { gte: todayStart },
    },
  });

  return NextResponse.json({
    maxPlays: MAX_TREASURE_PLAYS_PER_DAY,
    usedPlays: count,
    remainingPlays: Math.max(0, MAX_TREASURE_PLAYS_PER_DAY - count),
  });
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ message: "Please log in to play." }, { status: 401 });
    }

    const userId = (session.user as any).id as string;

    // Fraud protection: no VPN/Proxy
    const vpnCheck = await assertNoVpn(req, "treasure-rush");
    if (!vpnCheck.allowed) {
      return vpnCheck.errorResponse!;
    }

    // Rate limit: 20 per minute
    const limit = await rateLimitAsync(`treasure:${userId}`, 20, 60 * 1000);
    if (!limit.success) {
      return rateLimitExceededResponse(limit);
    }

    const body = await req.json().catch(() => ({}));
    const action = body.action || "start";
    const secret = getSecret();
    const todayStart = getTodayStartUTC();

    if (action === "start") {
      if (isGameAdGateEnabled()) {
        const gate = await verifyAndConsumeGamePassTokenPersistent(body.adPassToken, userId);
        if (!gate.valid) {
          return NextResponse.json({ success: false, message: gate.reason }, { status: 403 });
        }
      }

      const count = await prisma.walletTransaction.count({
        where: {
          wallet: { userId },
          type: "OFFER_REWARD",
          referenceId: { startsWith: `TREASURE-${userId}-` },
          createdAt: { gte: todayStart },
        },
      });

      if (count >= MAX_TREASURE_PLAYS_PER_DAY) {
        return NextResponse.json(
          {
            success: false,
            message: `You've used all ${MAX_TREASURE_PLAYS_PER_DAY} daily Treasure Rush plays! Check back tomorrow.`,
            remainingPlays: 0,
          },
          { status: 429 }
        );
      }

      const nonce = crypto.randomBytes(12).toString("hex");
      const sessionToken = signTreasureSession(userId, nonce, secret);

      return NextResponse.json({
        success: true,
        sessionToken,
        chestCount: TREASURE_CHEST_COUNT,
        remainingPlays: MAX_TREASURE_PLAYS_PER_DAY - count,
      });
    }

    if (action === "pick") {
      const { sessionToken, chestIndex } = body;
      if (!sessionToken || typeof sessionToken !== "string") {
        return NextResponse.json({ message: "Missing session token." }, { status: 400 });
      }

      const pickedIdx = Number(chestIndex);
      if (!Number.isInteger(pickedIdx) || pickedIdx < 0 || pickedIdx >= TREASURE_CHEST_COUNT) {
        return NextResponse.json({ message: "Please select a valid treasure chest." }, { status: 400 });
      }

      const decoded = verifyTreasureSession(sessionToken, secret);
      if (!decoded || decoded.userId !== userId) {
        return NextResponse.json({ message: "Invalid or expired Treasure Rush session." }, { status: 403 });
      }

      const referenceId = `TREASURE-${userId}-${decoded.nonce}`;
      const { prize } = selectWeightedTreasurePrize();
      const board = generateTreasureBoard(pickedIdx, prize);

      const txResult = await prisma.$transaction(
        async (tx) => {
          const existing = await tx.walletTransaction.findUnique({
            where: { referenceId },
          });
          if (existing) {
            throw new Error("This Treasure Rush round has already been claimed.");
          }

          const count = await tx.walletTransaction.count({
            where: {
              wallet: { userId },
              type: "OFFER_REWARD",
              referenceId: { startsWith: `TREASURE-${userId}-` },
              createdAt: { gte: todayStart },
            },
          });

          if (count >= MAX_TREASURE_PLAYS_PER_DAY) {
            throw new Error("Daily Treasure Rush limit reached.");
          }

          const wallet = await tx.wallet.findUnique({ where: { userId } });
          if (!wallet) throw new Error("Wallet not found.");

          let newCoins = wallet.availableCoins;
          let newTickets = 0;

          if (prize.rewardType === "COINS") {
            const updatedWallet = await tx.wallet.update({
              where: { id: wallet.id },
              data: {
                availableCoins: { increment: prize.amount },
                lifetimeEarnedCoins: { increment: prize.amount },
              },
            });
            newCoins = updatedWallet.availableCoins;
          } else {
            const updatedUser = await tx.user.update({
              where: { id: userId },
              data: { tickets: { increment: prize.amount } },
            });
            newTickets = updatedUser.tickets;
          }

          await tx.walletTransaction.create({
            data: {
              walletId: wallet.id,
              type: "OFFER_REWARD",
              coins: prize.rewardType === "COINS" ? prize.amount : 0,
              status: "APPROVED",
              description: `Treasure Rush: Opened chest #${pickedIdx + 1} (${prize.label})`,
              provider: "treasure_rush_arcade",
              referenceId,
            },
          });

          return {
            newCoins,
            newTickets,
            remainingPlays: Math.max(0, MAX_TREASURE_PLAYS_PER_DAY - (count + 1)),
          };
        },
        { maxWait: 15000, timeout: 30000 }
      );

      return NextResponse.json({
        success: true,
        pickedIndex: pickedIdx,
        prize,
        board,
        newCoins: txResult.newCoins,
        newTickets: txResult.newTickets,
        remainingPlays: txResult.remainingPlays,
        message: `🏴‍☠️ You opened chest #${pickedIdx + 1} and won ${prize.label}!`,
      });
    }

    return NextResponse.json({ message: "Invalid action." }, { status: 400 });
  } catch (err: any) {
    console.error("[TreasureRush] Error:", err.message);
    if (err.code === "P2002" || err.message?.includes("already been claimed")) {
      return NextResponse.json({ message: "This Treasure Rush round has already been claimed." }, { status: 409 });
    }
    if (err.message?.includes("limit reached")) {
      return NextResponse.json({ message: err.message }, { status: 429 });
    }
    return NextResponse.json(
      { message: err.message || "Failed to process Treasure Rush." },
      { status: 500 }
    );
  }
}
