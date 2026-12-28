/**
 * Monlix S2S Postback Webhook
 * Endpoint: GET /api/webhooks/monlix
 */

import { NextRequest, NextResponse } from "next/server";
import { monlixAdapter } from "@/lib/providers/monlix";
import { creditUser, reversalUser } from "@/lib/offerwall";

export async function GET(req: NextRequest) {
  try {
    const verification = await monlixAdapter.verifyPostback(req.nextUrl.searchParams);
    if (!verification.isValid || !verification.event) {
      return NextResponse.json(
        { message: `Unauthorized: ${verification.reason}` },
        { status: 401 }
      );
    }

    const event = verification.event;
    if (event.isReversal) {
      await reversalUser({
        userId: event.userId,
        coins: event.coinsToAdd,
        provider: event.provider,
        externalTxId: event.externalTxId,
        description: event.offerTitle ?? "Monlix reversal",
      });
      return NextResponse.json({ message: "Reversal processed" }, { status: 200 });
    }

    await creditUser({
      userId: event.userId,
      coins: event.coinsToAdd,
      provider: event.provider,
      externalTxId: event.externalTxId,
      description: event.offerTitle ?? "Monlix task reward",
      type: "OFFER_REWARD",
    });

    return NextResponse.json({ message: "Reward credited successfully" }, { status: 200 });
  } catch (error: any) {
    console.error("[Monlix] Webhook error:", error.message);
    if (error.message?.includes("Wallet not found")) {
      return NextResponse.json({ message: error.message }, { status: 404 });
    }
    return NextResponse.json({ message: "Internal server error" }, { status: 500 });
  }
}
