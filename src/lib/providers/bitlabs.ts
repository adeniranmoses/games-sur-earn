import crypto from "crypto";
import { OfferwallProviderAdapter, VerificationResult } from "./types";

const BITLABS_OFFERS_API_URL = "https://api.bitlabs.ai/v2/client/offers";
const BITLABS_OFFERS_TIMEOUT_MS = 8000;

export interface BitLabsRawOfferEvent {
  id?: string | number;
  uuid?: string;
  name?: string;
  type?: string;
  payable?: boolean;
  points?: string | number | null;
  promotional_points?: string | number | null;
  payout?: string | number | null;
  status?: string;
  ttc_minutes?: number | null;
  is_game?: boolean;
}

export interface BitLabsRawOffer {
  id?: string | number;
  anchor?: string;
  name?: string;
  description?: string;
  requirements?: string;
  things_to_know?: string;
  disclaimer?: string;
  click_url?: string;
  icon_url?: string;
  categories?: Array<string | { name?: string }>;
  app_metadata?: {
    categories?: string[];
    screenshot_urls?: string[];
  };
  creatives?: {
    images?: {
      icon?: string;
      banner?: string;
    };
  };
  confirmation_time?: string;
  is_game?: boolean;
  web_to_mobile?: boolean;
  total_points?: string | number | null;
  payout?: string | number | null;
  events?: BitLabsRawOfferEvent[];
  stats?: {
    average_time_to_complete?: string;
    conversion_rate?: string;
  };
}

export interface BitLabsOfferMilestone {
  id: string;
  name: string;
  points: number;
  payable: boolean;
}

export interface NormalizedBitLabsOffer {
  id: string;
  externalOfferId: string;
  provider: string;
  title: string;
  description: string;
  category: "GAME" | "SURVEY" | "APP" | "VIDEO" | "SIGNUP";
  difficulty: string;
  rewardCoins: number;
  timeEstimate: string;
  device: string;
  countryCode: string;
  iconUrl: string | null;
  bannerUrl: string | null;
  instructions: string | null;
  externalUrl: string;
  confirmationTime?: string | null;
  disclaimer?: string | null;
  events?: BitLabsOfferMilestone[];
}

export interface FetchBitLabsOffersOptions {
  userId: string;
  limit?: number;
  isGame?: boolean;
  devices?: string;
  clientIp?: string | null;
  userAgent?: string | null;
}

export interface FetchBitLabsOffersResult {
  configured: boolean;
  offers: NormalizedBitLabsOffer[];
  error?: string;
}

function isValidHttpUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isPublicIp(ip?: string | null): boolean {
  if (!ip) return false;
  const trimmed = ip.trim();
  if (!trimmed || trimmed === "localhost" || trimmed === "::1") return false;
  if (trimmed.startsWith("127.") || trimmed.startsWith("10.") || trimmed.startsWith("192.168.")) {
    return false;
  }
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(trimmed)) return false;
  if (trimmed.startsWith("fc00:") || trimmed.startsWith("fd") || trimmed.startsWith("fe80:")) {
    return false;
  }
  return true;
}

function toPositiveCoins(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num);
}

function extractCategoryNames(raw: BitLabsRawOffer): string[] {
  const names: string[] = [];
  if (Array.isArray(raw.categories)) {
    for (const c of raw.categories) {
      if (typeof c === "string") names.push(c.toLowerCase());
      else if (c && typeof c.name === "string") names.push(c.name.toLowerCase());
    }
  }
  if (Array.isArray(raw.app_metadata?.categories)) {
    for (const c of raw.app_metadata.categories) {
      if (typeof c === "string") names.push(c.toLowerCase());
    }
  }
  return names;
}

export function inferBitLabsOfferCategory(
  raw: BitLabsRawOffer
): "GAME" | "SURVEY" | "APP" | "VIDEO" | "SIGNUP" {
  const cats = extractCategoryNames(raw);
  if (raw.is_game || cats.some((c) => c.includes("game"))) {
    return "GAME";
  }
  if (cats.some((c) => c.includes("survey") || c.includes("poll"))) {
    return "SURVEY";
  }
  if (cats.some((c) => c.includes("video") || c.includes("watch"))) {
    return "VIDEO";
  }
  if (cats.some((c) => c.includes("signup") || c.includes("sign-up") || c.includes("lead gen"))) {
    return "SIGNUP";
  }
  return "APP";
}

/**
 * Normalizes a BitLabs OffersV2 item into the marketplace Offer format.
 * Returns null if the offer lacks a valid external click URL or positive reward.
 */
export function normalizeBitLabsOffer(raw: BitLabsRawOffer): NormalizedBitLabsOffer | null {
  if (!raw || raw.id === undefined || raw.id === null) return null;
  if (!isValidHttpUrl(raw.click_url)) return null;

  const events: BitLabsOfferMilestone[] = Array.isArray(raw.events)
    ? raw.events
        .map((ev, idx) => {
          const pts =
            toPositiveCoins(ev.promotional_points ?? ev.points) ||
            (Number.isFinite(Number(ev.payout)) && Number(ev.payout) > 0
              ? Math.round(Number(ev.payout) * 1000)
              : 0);
          return {
            id: String(ev.uuid ?? ev.id ?? `evt-${idx}`),
            name: (ev.name || `Step ${idx + 1}`).trim(),
            points: pts,
            payable: ev.payable !== false,
          };
        })
        .filter((ev) => ev.payable && ev.points > 0)
    : [];

  let rewardCoins = toPositiveCoins(raw.total_points);
  if (rewardCoins <= 0 && events.length > 0) {
    rewardCoins = events.reduce((sum, ev) => sum + ev.points, 0);
  }
  if (rewardCoins <= 0 && Number.isFinite(Number(raw.payout)) && Number(raw.payout) > 0) {
    rewardCoins = Math.round(Number(raw.payout) * 1000);
  }
  if (rewardCoins <= 0) return null;

  const title = (raw.anchor || raw.name || "BitLabs Offer").trim();
  const description = (
    raw.description ||
    raw.requirements ||
    "Complete the offer steps via BitLabs to earn coins."
  ).trim();

  const iconCandidate = raw.creatives?.images?.icon || raw.icon_url;
  const bannerCandidate = raw.creatives?.images?.banner || raw.app_metadata?.screenshot_urls?.[0];
  const category = inferBitLabsOfferCategory(raw);

  const instructionParts: string[] = [];
  if (raw.requirements?.trim()) instructionParts.push(raw.requirements.trim());
  if (raw.things_to_know?.trim()) instructionParts.push(raw.things_to_know.trim());
  if (instructionParts.length === 0 && events.length > 0) {
    instructionParts.push(
      events.map((ev, i) => `${i + 1}. ${ev.name} (+${ev.points.toLocaleString()} Coins)`).join("\n")
    );
  }

  return {
    id: `bitlabs-${String(raw.id)}`,
    externalOfferId: String(raw.id),
    provider: "bitlabs",
    title,
    description,
    category,
    difficulty: events.length > 2 || category === "GAME" ? "Medium" : "Easy",
    rewardCoins,
    timeEstimate:
      raw.stats?.average_time_to_complete?.trim() ||
      raw.confirmation_time?.trim() ||
      (category === "GAME" ? "Multi-step" : "~10 mins"),
    device: raw.web_to_mobile ? "MOBILE" : "ALL",
    countryCode: "GLOBAL",
    iconUrl: isValidHttpUrl(iconCandidate) ? iconCandidate.trim() : null,
    bannerUrl: isValidHttpUrl(bannerCandidate) ? bannerCandidate.trim() : null,
    instructions: instructionParts.length > 0 ? instructionParts.join("\n\n") : null,
    externalUrl: raw.click_url.trim(),
    confirmationTime: raw.confirmation_time?.trim() || null,
    disclaimer: raw.disclaimer?.trim() || null,
    events: events.length > 0 ? events : undefined,
  };
}

/**
 * BitLabs Offerwall Provider Adapter
 *
 * Handles:
 *  - Generating the survey/offer wall launch URL (iframe/redirect)
 *  - Fetching live BitLabs Offers for the authenticated user
 *  - Validating incoming postback signatures (HMAC-SHA1 of full URL)
 *
 * Env vars:
 *   BITLABS_APP_TOKEN   — App Token from BitLabs Dashboard (used in launch URL & X-Api-Token)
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
   * Fetches live offers for the user from BitLabs Offers V2 API.
   * Never throws on upstream outage — returns structured error metadata instead.
   */
  async fetchOffers(options: FetchBitLabsOffersOptions): Promise<FetchBitLabsOffersResult> {
    if (!this.isConfigured()) {
      return {
        configured: false,
        offers: [],
        error: "BitLabs is not configured yet. Please set BITLABS_APP_TOKEN in environment variables.",
      };
    }

    const url = new URL(BITLABS_OFFERS_API_URL);
    const limit = Math.min(50, Math.max(1, Math.round(options.limit ?? 30)));
    url.searchParams.set("limit", String(limit));

    if (typeof options.isGame === "boolean") {
      url.searchParams.set("is_game", options.isGame ? "true" : "false");
    }
    if (options.devices?.trim()) {
      url.searchParams.set("devices", options.devices.trim());
    }
    if (isPublicIp(options.clientIp)) {
      url.searchParams.set("client_ip", options.clientIp!.trim());
    }
    if (options.userAgent?.trim()) {
      url.searchParams.set("client_user_agent", options.userAgent.trim());
    }

    try {
      const res = await fetch(url.toString(), {
        method: "GET",
        headers: {
          Accept: "application/json",
          "X-Api-Token": this.appToken.trim(),
          "X-User-Id": options.userId,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(BITLABS_OFFERS_TIMEOUT_MS),
      });

      const payload = await res.json().catch(() => null);

      if (!res.ok) {
        const apiErrMsg =
          payload?.error?.details?.msg ||
          payload?.error?.message ||
          payload?.message ||
          `BitLabs Offers API returned HTTP ${res.status}`;
        return {
          configured: true,
          offers: [],
          error: String(apiErrMsg),
        };
      }

      if (payload?.error) {
        const apiErrMsg =
          payload.error?.details?.msg ||
          payload.error?.message ||
          "BitLabs returned an offer error.";
        return {
          configured: true,
          offers: [],
          error: String(apiErrMsg),
        };
      }

      const rawOffers: BitLabsRawOffer[] = Array.isArray(payload?.data?.offers)
        ? payload.data.offers
        : [];

      const offers = rawOffers
        .map(normalizeBitLabsOffer)
        .filter((o): o is NormalizedBitLabsOffer => o !== null);

      return {
        configured: true,
        offers,
      };
    } catch (err: any) {
      const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
      return {
        configured: true,
        offers: [],
        error: isTimeout
          ? "BitLabs Offers request timed out. Please try again."
          : "Unable to reach BitLabs Offers API right now.",
      };
    }
  }

  /**
   * Validates a BitLabs postback using HMAC-SHA1 over the full URL.
   * Supports both Survey postbacks and Offer postbacks (including PENDING & RECONCILIATION).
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

    const uid = get("uid");
    const val = get("val");
    const tx_id = get("tx_id") || get("tx");
    const rawType = get("type"); // COMPLETE | COMPLETED | PENDING | SCREENOUT | RECONCILIATION | START_BONUS
    const offerState = get("offer_state"); // PENDING | COMPLETED | RECONCILED
    const offerId = get("offer_id");
    const taskId = get("task_id");
    const offerName = get("offer_name") || get("offer_title");
    const hash = get("hash");

    const normalizedType = (rawType || offerState || "").trim().toUpperCase();
    const normalizedOfferState = (offerState || "").trim().toUpperCase();
    const isOffer = Boolean(offerId || taskId || offerState);

    // ── 1. Validate required parameters ──────────────────────────────────
    if (!uid || !tx_id || val === null || !normalizedType) {
      return { isValid: false, reason: "Missing required parameters: uid, val, tx_id, type" };
    }

    // ── 2. SCREENOUT — valid postback but no reward ───────────────────────
    if (normalizedType === "SCREENOUT") {
      return {
        isValid: true,
        event: {
          userId: uid,
          coinsToAdd: 0,
          externalTxId: tx_id,
          provider: this.id,
          offerTitle: "BitLabs Survey Screenout",
          isReversal: false,
          isOffer: false,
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

    // ── 4. PENDING — acknowledge without crediting spendable balance ─────
    if (normalizedType === "PENDING" || normalizedOfferState === "PENDING") {
      return {
        isValid: true,
        event: {
          userId: uid,
          coinsToAdd: 0,
          externalTxId: tx_id,
          provider: this.id,
          offerTitle: offerName
            ? `BitLabs Offer Pending: ${offerName}`
            : `BitLabs Offer Pending (${offerId || tx_id})`,
          isReversal: false,
          isPending: true,
          isOffer: true,
          rawPayload: params,
        },
      };
    }

    // ── 5. Parse coin value ───────────────────────────────────────────────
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
    const isReversal =
      normalizedType === "RECONCILIATION" ||
      normalizedType === "RECONCILED" ||
      normalizedOfferState === "RECONCILED";

    const offerTitle = isOffer
      ? offerName
        ? `BitLabs Offer: ${offerName}`
        : `BitLabs Offer${offerId ? ` #${offerId}` : ""} (${normalizedType})`
      : `BitLabs Survey (${normalizedType})`;

    return {
      isValid: true,
      event: {
        userId: uid,
        coinsToAdd: Math.abs(coinsToAdd),
        externalTxId: tx_id,
        provider: this.id,
        offerTitle,
        isReversal,
        isPending: false,
        isOffer,
        rawPayload: params,
      },
    };
  }
}

export const bitlabsAdapter = new BitLabsAdapter();
