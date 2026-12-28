/**
 * Monlix Offerwall Provider Adapter
 *
 * Env vars:
 *   MONLIX_APP_ID     — App ID from Monlix Publisher Dashboard
 *   MONLIX_SECRET_KEY — Secret Key for MD5 postback verification
 *
 * Postback URL to register in Monlix Dashboard:
 *   https://yoursite.com/api/webhooks/monlix?userId={{userId}}&transactionId={{transactionId}}&rewardValue={{rewardValue}}&status={{status}}&taskName={{taskName}}&secretKey={{secretKey}}
 *
 * Signature check:
 *   Matches secretKey directly OR MD5(userId + MONLIX_SECRET_KEY)
 */

import crypto from "crypto";
import { OfferwallProviderAdapter, VerificationResult } from "./types";

function safeTextEqual(expected: string, received: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received, "utf8");
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export class MonlixAdapter implements OfferwallProviderAdapter {
  id = "monlix";
  name = "Monlix";
  type = "OFFER" as const;

  private get appId(): string {
    return (process.env.MONLIX_APP_ID ?? "").trim();
  }

  private get secretKey(): string {
    return (process.env.MONLIX_SECRET_KEY ?? "").trim();
  }

  isConfigured(): boolean {
    return Boolean(this.appId && this.appId !== "your_monlix_app_id_here");
  }

  generateLaunchUrl(userId: string): string {
    if (!this.isConfigured()) return "";
    const params = new URLSearchParams({
      appid: this.appId,
      userid: userId,
    });
    return `https://offers.monlix.com/?${params.toString()}`;
  }

  async verifyPostback(
    params: URLSearchParams | Record<string, any>
  ): Promise<VerificationResult> {
    const get = (key: string): string | null => {
      if (params instanceof URLSearchParams) return params.get(key);
      return params[key] ?? null;
    };

    const userId = get("userId") || get("userid");
    const txId = get("transactionId") || get("tx_id");
    const rewardValue = get("rewardValue") || get("reward");
    const status = (get("status") ?? "1").trim();
    const taskName = get("taskName") || "Monlix Task";
    const receivedSecret = get("secretKey") || get("hash");

    if (!userId || !txId || !rewardValue) {
      return { isValid: false, reason: "Missing required parameters: userId, transactionId, rewardValue" };
    }

    if (!this.secretKey && process.env.NODE_ENV === "production") {
      return { isValid: false, reason: "MONLIX_SECRET_KEY is not configured" };
    }

    if (this.secretKey) {
      if (!receivedSecret) return { isValid: false, reason: "Missing secretKey/hash parameter" };
      const expectedMd5 = crypto
        .createHash("md5")
        .update(`${userId}${this.secretKey}`)
        .digest("hex");

      const valid =
        safeTextEqual(this.secretKey, receivedSecret) ||
        safeTextEqual(expectedMd5, receivedSecret.toLowerCase());

      if (!valid) {
        return { isValid: false, reason: "Monlix signature mismatch" };
      }
    }

    const coins = Math.round(Math.abs(Number(rewardValue)));
    if (isNaN(coins) || coins <= 0) {
      return { isValid: false, reason: `Invalid rewardValue parameter: "${rewardValue}"` };
    }

    const isReversal = status === "2" || Number(rewardValue) < 0;

    return {
      isValid: true,
      event: {
        userId,
        coinsToAdd: coins,
        externalTxId: txId,
        provider: this.id,
        offerTitle: isReversal ? `Monlix Reversal: ${taskName}` : `Monlix: ${taskName}`,
        isReversal,
        isOffer: true,
        rawPayload: params,
      },
    };
  }
}

export const monlixAdapter = new MonlixAdapter();
