/**
 * TimeWall Offerwall Provider Adapter
 *
 * Env vars:
 *   TIMEWALL_SITE_ID    — Site ID (oid) from TimeWall Publisher Dashboard
 *   TIMEWALL_SECRET_KEY — Postback Secret Key for SHA-256 verification
 *
 * Postback URL to register in TimeWall Dashboard:
 *   https://yoursite.com/api/webhooks/timewall?userID={userID}&transactionID={transactionID}&revenue={revenue}&currencyAmount={currencyAmount}&type={type}&hash={hash}
 *
 * Hash algorithm (TimeWall standard):
 *   SHA-256(userID + revenue + TIMEWALL_SECRET_KEY) → hex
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

export class TimeWallAdapter implements OfferwallProviderAdapter {
  id = "timewall";
  name = "TimeWall";
  type = "OFFER" as const;

  private get siteId(): string {
    return (process.env.TIMEWALL_SITE_ID ?? "").trim();
  }

  private get secretKey(): string {
    return (process.env.TIMEWALL_SECRET_KEY ?? "").trim();
  }

  isConfigured(): boolean {
    return Boolean(this.siteId && this.siteId !== "your_timewall_site_id_here");
  }

  generateLaunchUrl(userId: string): string {
    if (!this.isConfigured()) return "";
    const params = new URLSearchParams({
      oid: this.siteId,
      uid: userId,
    });
    return `https://timewall.io/users/login?${params.toString()}`;
  }

  async verifyPostback(
    params: URLSearchParams | Record<string, any>
  ): Promise<VerificationResult> {
    const get = (key: string): string | null => {
      if (params instanceof URLSearchParams) return params.get(key);
      return params[key] ?? null;
    };

    const userId = get("userID") || get("uid");
    const txId = get("transactionID") || get("tx_id");
    const revenue = get("revenue") ?? "";
    const currencyAmount = get("currencyAmount") || get("reward");
    const type = (get("type") ?? "credit").trim().toLowerCase();
    const hash = get("hash");

    if (!userId || !txId || !currencyAmount) {
      return { isValid: false, reason: "Missing required parameters: userID, transactionID, currencyAmount" };
    }

    if (!this.secretKey && process.env.NODE_ENV === "production") {
      return { isValid: false, reason: "TIMEWALL_SECRET_KEY is not configured" };
    }

    if (this.secretKey) {
      if (!hash) return { isValid: false, reason: "Missing hash parameter" };
      const expected = crypto
        .createHash("sha256")
        .update(`${userId}${revenue}${this.secretKey}`)
        .digest("hex");

      if (!safeHexEqual(expected, hash)) {
        return { isValid: false, reason: "SHA-256 signature mismatch" };
      }
    }

    const coins = Math.round(Math.abs(Number(currencyAmount)));
    if (isNaN(coins) || coins <= 0) {
      return { isValid: false, reason: `Invalid currencyAmount parameter: "${currencyAmount}"` };
    }

    const isReversal = type === "chargeback" || type === "2" || Number(currencyAmount) < 0;

    return {
      isValid: true,
      event: {
        userId,
        coinsToAdd: coins,
        externalTxId: txId,
        provider: this.id,
        offerTitle: isReversal
          ? `TimeWall Chargeback (tx: ${txId})`
          : `TimeWall Task Reward (tx: ${txId})`,
        isReversal,
        isOffer: true,
        rawPayload: params,
      },
    };
  }
}

export const timewallAdapter = new TimeWallAdapter();
