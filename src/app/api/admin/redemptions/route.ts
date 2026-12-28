import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin-auth";
import { createNotification } from "@/lib/notifications";
import { sendRedemptionStatusEmail } from "@/lib/email";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (auth.errorResponse) return auth.errorResponse;
    const currentUserId = auth.adminId;

    const body = await req.json();
    const { redemptionId, action, adminNotes, providerTxId } = body;

    if (!redemptionId || !action || !["APPROVE", "REJECT"].includes(action)) {
      return NextResponse.json(
        { message: "Invalid parameters. action must be 'APPROVE' or 'REJECT'." },
        { status: 400 }
      );
    }

    // Process the redemption update atomically
    const result = await prisma.$transaction(async (tx) => {
      const redemption = await tx.redemptionRequest.findUnique({
        where: { id: redemptionId },
        include: { user: { include: { wallet: true } } },
      });

      if (!redemption) {
        throw new Error("Redemption request not found.");
      }

      if (redemption.status !== "PENDING" && redemption.status !== "PROCESSING") {
        throw new Error(`Cannot process redemption with current status: ${redemption.status}`);
      }

      const wallet = redemption.user.wallet;
      if (!wallet) {
        throw new Error("User wallet not found.");
      }

      const coinsSpent = redemption.coinsSpent;

      if (action === "APPROVE") {
        // Step 1: Atomically claim redemption to prevent concurrent double-approval
        const claimed = await tx.redemptionRequest.updateMany({
          where: {
            id: redemptionId,
            status: { in: ["PENDING", "PROCESSING"] },
          },
          data: {
            status: "COMPLETED",
            adminNotes: adminNotes || "Fulfilled by administrator",
            providerTxId: providerTxId || null,
          },
        });
        if (claimed.count === 0) {
          throw new Error(`Cannot process redemption with current status: ${redemption.status}`);
        }

        const updatedRedemption = await tx.redemptionRequest.findUniqueOrThrow({
          where: { id: redemptionId },
        });

        // Step 2: Atomically decrement reserved coins from wallet
        const walletDebited = await tx.wallet.updateMany({
          where: {
            id: wallet.id,
            reservedCoins: { gte: coinsSpent },
          },
          data: {
            reservedCoins: { decrement: coinsSpent },
          },
        });
        if (walletDebited.count === 0) {
          throw new Error("Insufficient reserved coins to fulfill this redemption.");
        }
        const updatedWallet = await tx.wallet.findUniqueOrThrow({
          where: { id: wallet.id },
        });

        // Step 3: Record fulfillment ledger row
        await tx.walletTransaction.create({
          data: {
            walletId: wallet.id,
            type: "WITHDRAWAL_PAID",
            coins: coinsSpent,
            status: "PAID",
            description: `Payout fulfilled: ${redemption.payoutMethod} (${redemption.displayCurrency} ${redemption.rewardValue}) to ${redemption.payoutAddress}`,
            externalTxId: providerTxId || null,
            referenceId: `FULFILL-${redemption.id}-${Date.now()}`,
          },
        });

        // Step 4: Audit log
        await tx.auditLog.create({
          data: {
            userId: currentUserId,
            action: "WITHDRAWAL_APPROVED",
            details: JSON.stringify({
              targetUserId: redemption.userId,
              redemptionId: redemption.id,
              coinsSpent,
              payoutMethod: redemption.payoutMethod,
              providerTxId: providerTxId || null,
              notes: adminNotes,
            }),
          },
        });

        // Step 5: Notify user in their bell dropdown
        await createNotification(tx, redemption.userId, {
          type: "REDEMPTION_APPROVED",
          title: "✅ Payout Approved!",
          message: `Your ${redemption.payoutMethod.replace("_", " ").toLowerCase()} redemption (${redemption.displayCurrency} ${Number(redemption.rewardValue).toFixed(2)}) has been fulfilled.`,
          metadata: {
            redemptionId: redemption.id,
            coinsSpent,
            payoutMethod: redemption.payoutMethod,
            providerTxId: providerTxId || null,
          },
        });

        return {
          updatedRedemption,
          updatedWallet,
          action: "APPROVED" as const,
          userEmail: redemption.user.email,
          userName: redemption.user.name,
          payoutMethod: redemption.payoutMethod,
          rewardDisplay: `${redemption.displayCurrency} ${Number(redemption.rewardValue).toFixed(2)}`,
          coinsSpent,
        };
      } else {
        // action === "REJECT" (Refunds coins back to user)
        // Step 1: Atomically claim redemption to prevent concurrent double-refund
        const claimed = await tx.redemptionRequest.updateMany({
          where: {
            id: redemptionId,
            status: { in: ["PENDING", "PROCESSING"] },
          },
          data: {
            status: "REFUNDED",
            adminNotes: adminNotes || "Rejected by administrator. Coins refunded.",
          },
        });
        if (claimed.count === 0) {
          throw new Error(`Cannot process redemption with current status: ${redemption.status}`);
        }

        const updatedRedemption = await tx.redemptionRequest.findUniqueOrThrow({
          where: { id: redemptionId },
        });

        // Step 2: Atomically refund coins (decrement reserved, increment available)
        const walletRefunded = await tx.wallet.updateMany({
          where: {
            id: wallet.id,
            reservedCoins: { gte: coinsSpent },
          },
          data: {
            reservedCoins: { decrement: coinsSpent },
            availableCoins: { increment: coinsSpent },
          },
        });
        if (walletRefunded.count === 0) {
          throw new Error("Insufficient reserved coins to refund this redemption.");
        }
        const updatedWallet = await tx.wallet.findUniqueOrThrow({
          where: { id: wallet.id },
        });

        // Step 3: Record refund ledger row
        await tx.walletTransaction.create({
          data: {
            walletId: wallet.id,
            type: "WITHDRAWAL_REFUND",
            coins: coinsSpent,
            status: "APPROVED",
            description: `Payout rejected & refunded: ${adminNotes || "Administrative rejection"}`,
            referenceId: `REFUND-${redemption.id}-${Date.now()}`,
          },
        });

        // Step 4: Audit log
        await tx.auditLog.create({
          data: {
            userId: currentUserId,
            action: "WITHDRAWAL_REJECTED",
            details: JSON.stringify({
              targetUserId: redemption.userId,
              redemptionId: redemption.id,
              coinsRefunded: coinsSpent,
              reason: adminNotes,
            }),
          },
        });

        // Step 5: Notify user of rejection & refund
        await createNotification(tx, redemption.userId, {
          type: "REDEMPTION_REJECTED",
          title: "❌ Payout Rejected & Refunded",
          message: `Your ${redemption.payoutMethod.replace("_", " ").toLowerCase()} request was rejected and ${coinsSpent.toLocaleString()} Coins were refunded to your wallet.${adminNotes ? ` Reason: ${adminNotes}` : ""}`,
          metadata: {
            redemptionId: redemption.id,
            coinsRefunded: coinsSpent,
            reason: adminNotes || null,
          },
        });

        return {
          updatedRedemption,
          updatedWallet,
          action: "REFUNDED" as const,
          userEmail: redemption.user.email,
          userName: redemption.user.name,
          payoutMethod: redemption.payoutMethod,
          rewardDisplay: `${redemption.displayCurrency} ${Number(redemption.rewardValue).toFixed(2)}`,
          coinsSpent,
        };
      }
    }, {
      maxWait: 15000,
      timeout: 30000,
    });

    // Send transactional email notification (non-blocking if SMTP/Resend fails)
    sendRedemptionStatusEmail({
      email: result.userEmail,
      name: result.userName,
      status: result.action === "APPROVED" ? "APPROVED" : "REJECTED",
      payoutMethod: result.payoutMethod,
      rewardDisplay: result.rewardDisplay,
      coins: result.coinsSpent,
      notes: adminNotes || null,
      providerTxId: providerTxId || null,
    }).catch((err) => console.error("[Admin Redemption Email] Failed:", err));

    return NextResponse.json({
      message: `Redemption ${result.action.toLowerCase()} successfully.`,
      redemption: result.updatedRedemption,
    });
  } catch (error: any) {
    console.error("Admin redemption error:", error.message);
    return NextResponse.json({ message: error.message || "Failed to process redemption." }, { status: 500 });
  }
}
