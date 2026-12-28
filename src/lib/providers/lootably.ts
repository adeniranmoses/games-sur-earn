/**
 * Lootably Offerwall Provider Adapter
 *
 * Env vars:
 *   LOOTABLY_PLACEMENT_ID    — Placement ID from Lootably Publisher Dashboard
 *   LOOTABLY_POSTBACK_SECRET — Postback Secret Key for SHA-256 verification
 *
 * Postback URL to register in Lootably Dashboard:
 *   https://yoursite.com/api/webhooks/lootably?userID={userID}&transactionID={transactionID}&ip={ip}&revenue={revenue}&currencyReward={currencyReward}&status={status}&offerName={offerName}&hash={hash}
 *
 * Hash algorithm (Lootably standard):
 *   SHA-256(userID + ip + revenue + currencyReward + LOOTABLY_POSTBACK_SECRET) → hex
 */

import crypto from "crypto";
import { OfferwallProviderAdapter, VerificationResult } from "./types";

function safeHexEqual(expected: string, received: string): boolean {
  try {
    const a = Buffer.from(expected.toLowerCase(), "hex");
    const b = Buffer.from(received.toLowerCase(), "hex");
    return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export class LootablyAdapter implements OfferwallProviderAdapter {
  id = "lootably";
  name = "Lootably";
  type = "OFFER" as const;

  private get placementId(): string {
    return (process.env.LOOTABLY_PLACEMENT_ID ?? "").trim();
  }

  private get postbackSecret(): string {
    return (process.env.LOOTABLY_POSTBACK_SECRET ?? "").trim();
  }

  isConfigured(): boolean {
    return Boolean(this.placementId && this.placementId !== "your_lootably_placement_id_here");
  }

  generateLaunchUrl(userId: string): string {
    if (!this.isConfigured()) return "";
    const params = new URLSearchParams({
      placementID: this.placementId,
      sid: userId,
    });
    return `https://wall.lootably.com/?${params.toString()}`;
  }

  async verifyPostback(
    params: URLSearchParams | Record<string, any>
  ): Promise<VerificationResult> {
    const get = (key: string): string | null => {
      if (params instanceof URLSearchParams) return params.get(key);
      return params[key] ?? null;
    };

    const userId = get("userID") || get("sid");
    const txId = get("transactionID") || get("tx_id");
    const ip = get("ip") ?? "";
    const revenue = get("revenue") ?? "";
    const currencyReward = get("currencyReward") ?? get("reward") ?? "";
    const status = (get("status") ?? "1").trim();
    const offerName = get("offerName") || "Lootably Offer";
    const hash = get("hash");

    if (!userId || !txId || !currencyReward) {
      return { isValid: false, reason: "Missing required parameters: userID, transactionID, currencyReward" };
    }

    if (!this.postbackSecret && process.env.NODE_ENV === "production") {
      return { isValid: false, reason: "LOOTABLY_POSTBACK_SECRET is not configured" };
    }

    if (this.postbackSecret) {
      if (!hash) return { isValid: false, reason: "Missing hash parameter" };
      const expected = crypto
        .createHash("sha256")
        .update(`${userId}${ip}${revenue}${currencyReward}${this.postbackSecret}`)
        .digest("hex");

      if (!safeHexEqual(expected, hash)) {
        return { isValid: false, reason: "SHA-256 signature mismatch" };
      }
    }

    const coins = Math.round(Math.abs(Number(currencyReward)));
    if (isNaN(coins) || coins <= 0) {
      return { isValid: false, reason: `Invalid currencyReward parameter: "${currencyReward}"` };
    }

    const isReversal = status === "0" || Number(currencyReward) < 0;

    return {
      isValid: true,
      event: {
        userId,
        coinsToAdd: coins,
        externalTxId: txId,
        provider: this.id,
        offerTitle: isReversal ? `Lootably Reversal: ${offerName}` : `Lootably: ${offerName}`,
        isReversal,
        isOffer: true,
        rawPayload: params,
      },
    };
  }
}

export const lootablyAdapter = new LootablyAdapter();
