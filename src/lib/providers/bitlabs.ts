import crypto from "crypto";
import { OfferwallProviderAdapter, VerificationResult } from "./types";

/**
 * BitLabs Offerwall Provider Adapter
 *
 * Handles:
 *  - Generating the survey wall launch URL (iframe/redirect)
 *  - Validating incoming postback signatures (HMAC-SHA1 of full URL)
 *
 * Env vars:
 *   BITLABS_APP_TOKEN   — App Token from BitLabs Dashboard (used in launch URL)
 *   BITLABS_APP_SECRET  — App Secret from BitLabs Dashboard (used for HMAC-SHA1 signature validation)
 *
 * Official postback format:
 *   GET ?uid={userId}&val={coins}&tx_id={txId}&type={COMPLETE|SCREENOUT|RECONCILIATION|START_BONUS}&raw={usdPayout}&hash={hmac-sha1}
 *
 * Official hash algorithm:
 *   HMAC-SHA1(fullUrlWithoutHashParam, BITLABS_APP_SECRET) → hex
 */
export class BitLabsAdapter implements OfferwallProviderAdapter {
  id = "bitlabs";
  name = "BitLabs";
  type = "SURVEY" as const;

  private appToken: string;
  private appSecret: string;

  constructor() {
    this.appToken = process.env.BITLABS_APP_TOKEN ?? "";
    this.appSecret = process.env.BITLABS_APP_SECRET ?? "";
  }

  /**
   * Returns true if a real BitLabs App Token is configured.
   */
  isConfigured(): boolean {
    return Boolean(
      this.appToken &&
      this.appToken.trim() !== "" &&
      this.appToken.trim() !== "your_bitlabs_app_token_here"
    );
  }

  /**
   * Returns the BitLabs survey wall URL for embedding.
   * Returns an empty string when BITLABS_APP_TOKEN is not configured so callers
   * do not recursively iframe /earn inside itself.
   */
  generateLaunchUrl(userId: string, userCountry?: string): string {
    if (!this.isConfigured()) {
      return "";
    }
    const params = new URLSearchParams({ token: this.appToken.trim(), uid: userId });
    if (userCountry) params.set("country", userCountry);
    return `https://web.bitlabs.ai/?${params.toString()}`;
  }

  /**
   * Validates a BitLabs postback using HMAC-SHA1 over the full URL.
   *
   * BitLabs docs: sign everything in the URL BEFORE &hash=
   * The raw URL must be used exactly as received — no encoding/decoding.
   *
   * @param params   - URLSearchParams from req.nextUrl.searchParams
   * @param rawBody  - Full request URL string (req.url) for signature verification
   */
  async verifyPostback(
    params: URLSearchParams | Record<string, any>,
    rawBody?: string // we use rawBody as the full URL string
  ): Promise<VerificationResult> {
    const get = (key: string): string | null => {
      if (params instanceof URLSearchParams) return params.get(key);
      return params[key] ?? null;
    };

    const uid   = get("uid");
    const val   = get("val");
    const tx_id = get("tx_id");
    const type  = get("type");   // COMPLETE | SCREENOUT | RECONCILIATION | START_BONUS
    const hash  = get("hash");

    // ── 1. Validate required parameters ──────────────────────────────────
    if (!uid || !tx_id || val === null || !type) {
      return { isValid: false, reason: "Missing required parameters: uid, val, tx_id, type" };
    }

    // ── 2. SCREENOUT — valid postback but no reward ───────────────────────
    if (type === "SCREENOUT") {
      return {
        isValid: true,
        event: {
          userId: uid,
          coinsToAdd: 0,
          externalTxId: tx_id,
          provider: this.id,
          offerTitle: "BitLabs Survey Screenout",
          isReversal: false,
          rawPayload: params,
        },
      };
    }

    // ── 3. HMAC-SHA1 Signature Verification ──────────────────────────────
    // rawBody must be the full request URL (req.url)
    if (!this.appSecret && process.env.NODE_ENV === "production") {
      return { isValid: false, reason: "BITLABS_APP_SECRET is not configured" };
    }

    if (this.appSecret) {
      if (!hash) {
        return { isValid: false, reason: "Missing hash parameter" };
      }
      if (!rawBody) {
        return { isValid: false, reason: "Missing raw request URL for signature verification" };
      }

      const hashIndex = rawBody.indexOf("&hash=");
      if (hashIndex === -1) {
        return { isValid: false, reason: "No &hash= parameter found in URL" };
      }

      const urlWithoutHash = rawBody.substring(0, hashIndex);
      const expectedHash = crypto
        .createHmac("sha1", this.appSecret)
        .update(urlWithoutHash)
        .digest("hex");

      try {
        const signaturesMatch = crypto.timingSafeEqual(
          Buffer.from(expectedHash, "hex"),
          Buffer.from(hash, "hex")
        );
        if (!signaturesMatch) {
          return { isValid: false, reason: "HMAC-SHA1 signature mismatch" };
        }
      } catch {
        return { isValid: false, reason: "Invalid hash format" };
      }
    }
    // If appSecret is not configured in local dev/test mode, skip signature check

    // ── 4. Parse coin value ───────────────────────────────────────────────
    // BitLabs `val` is already in virtual currency (coins) when configured
    // at 1,000 Coins = $1.00 USD in the BitLabs dashboard.
    // Only convert from USD if `val` matches the raw USD amount or is fractional.
    const rawAmount = parseFloat(val);
    if (isNaN(rawAmount)) {
      return { isValid: false, reason: `Invalid val parameter: "${val}"` };
    }

    const rawUsdParam = get("raw");
    const rawUsd = rawUsdParam !== null ? parseFloat(rawUsdParam) : NaN;
    const isUsdVal =
      (!isNaN(rawUsd) && rawUsd > 0 && Math.abs(rawAmount - rawUsd) < 0.0001) ||
      (isNaN(rawUsd) && !Number.isInteger(rawAmount));

    const coinsToAdd = Math.round(isUsdVal ? rawAmount * 1000 : rawAmount);
    const isReversal = type === "RECONCILIATION";

    return {
      isValid: true,
      event: {
        userId: uid,
        coinsToAdd: Math.abs(coinsToAdd),
        externalTxId: tx_id,
        provider: this.id,
        offerTitle: `BitLabs Survey (${type})`,
        isReversal,
        rawPayload: params,
      },
    };
  }
}

export const bitlabsAdapter = new BitLabsAdapter();
