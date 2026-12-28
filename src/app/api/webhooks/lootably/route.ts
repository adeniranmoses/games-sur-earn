/**
 * Lootably S2S Postback Webhook
 * Endpoint: GET /api/webhooks/lootably
 */

import { NextRequest, NextResponse } from "next/server";
import { lootablyAdapter } from "@/lib/providers/lootably";
import { creditUser, reversalUser } from "@/lib/offerwall";

export async function GET(req: NextRequest) {
  try {
    const verification = await lootablyAdapter.verifyPostback(req.nextUrl.searchParams);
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
        description: event.offerTitle ?? "Lootably chargeback",
      });
      return NextResponse.json({ message: "Reversal processed" }, { status: 200 });
    }

    await creditUser({
      userId: event.userId,
      coins: event.coinsToAdd,
      provider: event.provider,
      externalTxId: event.externalTxId,
      description: event.offerTitle ?? "Lootably offer reward",
      type: "OFFER_REWARD",
    });

    return NextResponse.json({ message: "Reward credited successfully" }, { status: 200 });
  } catch (error: any) {
    console.error("[Lootably] Webhook error:", error.message);
    if (error.message?.includes("Wallet not found")) {
      return NextResponse.json({ message: error.message }, { status: 404 });
    }
    return NextResponse.json({ message: "Internal server error" }, { status: 500 });
  }
}
