import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { rateLimitAsync, rateLimitExceededResponse } from "@/lib/rate-limit";
import { assertNoVpn } from "@/lib/fraud";
import crypto from "crypto";

const VALID_PAYOUT_METHODS = new Set(["GIFT_CARD", "CRYPTO", "BANK_TRANSFER"]);

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ message: "Unauthorized: Please log in." }, { status: 401 });
    }

    const userId = (session.user as any).id as string;

    // Security: Block VPN/Proxy/Tor to prevent fraudulent withdrawal attempts
    const vpnCheck = await assertNoVpn(req, "redemption");
    if (!vpnCheck.allowed) {
      return vpnCheck.errorResponse!;
    }

    // Rate limit: Max 5 redemption requests per 10 minutes per user
    const limit = await rateLimitAsync(`redemption:${userId}`, 5, 10 * 60 * 1000);
    if (!limit.success) {
      return rateLimitExceededResponse(limit);
    }
    const body = await req.json().catch(() => ({}));
    const { productId, payoutMethod, payoutAddress } = body;

    if (!payoutMethod || !VALID_PAYOUT_METHODS.has(payoutMethod)) {
      return NextResponse.json(
        { message: "Invalid payout method. Must be GIFT_CARD, CRYPTO, or BANK_TRANSFER." },
        { status: 400 }
      );
    }

    const cleanAddress = typeof payoutAddress === "string" ? payoutAddress.trim() : "";
    if (!cleanAddress || cleanAddress.length > 255) {
      return NextResponse.json(
        { message: "A valid payout address (or recipient email) is required." },
        { status: 400 }
      );
    }

    // Security: Verify user account is active, email-verified, and below high-risk threshold
    const userRecord = await prisma.user.findUnique({
      where: { id: userId },
      select: { emailVerified: true, accountStatus: true, riskScore: true },
    });

    if (!userRecord) {
      return NextResponse.json({ message: "User not found." }, { status: 404 });
    }
    if (userRecord.accountStatus !== "ACTIVE") {
      return NextResponse.json(
        { message: "Your account is not active for withdrawals." },
        { status: 403 }
      );
    }
    if (!userRecord.emailVerified) {
      return NextResponse.json(
        { message: "Please verify your email address before requesting a withdrawal." },
        { status: 403 }
      );
    }
    if (userRecord.riskScore >= 65) {
      return NextResponse.json(
        { message: "Your account is currently flagged for security review. Please contact support." },
        { status: 403 }
      );
    }

    // 1. Fetch user & product information
    let coinsNeeded = 0;
    let rewardValue = 0;
    let displayCurrency = "USD";
    let productTitle = "";

    if (productId) {
      const product = await prisma.giftCardProduct.findUnique({
        where: { id: productId },
      });
      if (!product || !product.isActive) {
        return NextResponse.json({ message: "Selected reward is not currently available." }, { status: 404 });
      }
      coinsNeeded = product.coinsCost;
      rewardValue = Number(product.faceValue);
      displayCurrency = product.currency;
      productTitle = product.title;
    } else {
      // Direct crypto or custom withdrawal minimum (e.g. 1000 Coins = $1.00 minimum)
      const requestedCoins = Number(body.coins);
      if (!Number.isFinite(requestedCoins) || requestedCoins < 1000 || requestedCoins > 1_000_000) {
        return NextResponse.json(
          { message: "Redemption amount must be between 1,000 Coins ($1.00) and 1,000,000 Coins." },
          { status: 400 }
        );
      }
      coinsNeeded = Math.round(requestedCoins);
      rewardValue = coinsNeeded / 1000;
      displayCurrency = "USD";
      productTitle = `${payoutMethod} Redemption ($${rewardValue.toFixed(2)})`;
    }

    // 2. Perform Atomic Reservation
    // We deduct availableCoins, add to reservedCoins, and create ledger entry in one single transaction!
    const result = await prisma.$transaction(async (tx) => {
      // Lock and fetch current wallet
      const wallet = await tx.wallet.findUnique({
        where: { userId },
      });

      if (!wallet) {
        throw new Error("Wallet not found.");
      }

      // Step A: Atomically reserve coins only if availableCoins >= coinsNeeded
      const debited = await tx.wallet.updateMany({
        where: {
          id: wallet.id,
          availableCoins: { gte: coinsNeeded },
        },
        data: {
          availableCoins: { decrement: coinsNeeded },
          reservedCoins: { increment: coinsNeeded },
        },
      });

      if (debited.count === 0) {
        throw new Error("Insufficient balance: You do not have enough coins.");
      }

      const updatedWallet = await tx.wallet.findUniqueOrThrow({
        where: { id: wallet.id },
      });

      // Step B: Record the ledger audit trail
      const ledgerEntry = await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          type: "WITHDRAWAL_RESERVE",
          coins: coinsNeeded,
          status: "PENDING",
          description: `Redemption requested: ${productTitle} to ${cleanAddress}`,
          referenceId: `RED-${crypto.randomUUID()}`,
        },
      });

      // Step C: Create the redemption order
      const redemption = await tx.redemptionRequest.create({
        data: {
          userId,
          productId: productId || null,
          coinsSpent: coinsNeeded,
          displayCurrency,
          rewardValue,
          payoutMethod,
          payoutAddress: cleanAddress,
          status: "PENDING",
        },
      });

      return { updatedWallet, redemption, ledgerEntry };
    }, {
      maxWait: 15000,
      timeout: 30000,
    });

    return NextResponse.json(
      {
        message: "Redemption requested successfully! Your coins are reserved while processing.",
        redemptionId: result.redemption.id,
        newAvailableCoins: result.updatedWallet.availableCoins,
        reservedCoins: result.updatedWallet.reservedCoins,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("Redemption error:", error.message);
    if (error.message.includes("Insufficient balance")) {
      return NextResponse.json({ message: error.message }, { status: 400 });
    }
    return NextResponse.json({ message: error.message || "Failed to process redemption." }, { status: 500 });
  }
}
