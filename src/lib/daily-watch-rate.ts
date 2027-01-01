import crypto from "crypto";
import { DAILY_WATCH_RATE_CONFIG } from "./daily-watch-rate-config";

export { DAILY_WATCH_RATE_CONFIG };

export interface WatchRateTokenPayload {
  userId: string;
  utcDate: string;
  batchNumber: number;
  adIndex: number; // 1..5
  startedAt: number;
  nonce: string;
}

export function getUtcDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10); // YYYY-MM-DD
}

export function buildBatchReferenceId(
  userId: string,
  utcDate: string,
  batchNumber: number
): string {
  return `DAILY-RATE-${userId}-${utcDate}-B${batchNumber}`;
}

function getSigningSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("NEXTAUTH_SECRET is required in production.");
    }
    return "dev_watch_rate_fallback_secret_not_for_prod";
  }
  return secret;
}

export function signWatchRateAdToken(
  payload: WatchRateTokenPayload,
  secret: string = getSigningSecret()
): string {
  const data = `${payload.userId}:${payload.utcDate}:${payload.batchNumber}:${payload.adIndex}:${payload.startedAt}:${payload.nonce}`;
  const hmac = crypto.createHmac("sha256", secret).update(data).digest("hex");
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${hmac}`;
}

export function verifyWatchRateAdToken(
  token: string,
  secret: string = getSigningSecret()
): WatchRateTokenPayload | null {
  try {
    const [payloadB64, receivedHmac] = token.split(".");
    if (!payloadB64 || !receivedHmac || !/^[0-9a-f]{64}$/i.test(receivedHmac)) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as Partial<WatchRateTokenPayload>;

    if (
      !parsed.userId ||
      !parsed.utcDate ||
      !Number.isInteger(parsed.batchNumber) ||
      !Number.isInteger(parsed.adIndex) ||
      typeof parsed.startedAt !== "number" ||
      !parsed.nonce
    ) {
      return null;
    }

    const data = `${parsed.userId}:${parsed.utcDate}:${parsed.batchNumber}:${parsed.adIndex}:${parsed.startedAt}:${parsed.nonce}`;
    const expectedHmac = crypto
      .createHmac("sha256", secret)
      .update(data)
      .digest("hex");

    const receivedBuf = Buffer.from(receivedHmac, "hex");
    const expectedBuf = Buffer.from(expectedHmac, "hex");
    if (receivedBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(receivedBuf, expectedBuf)) return null;

    return parsed as WatchRateTokenPayload;
  } catch {
    return null;
  }
}

export function validateBatchTokens(params: {
  tokens: unknown;
  userId: string;
  utcDate: string;
  expectedBatchNumber: number;
  now?: number;
  secret?: string;
}): { ok: true } | { ok: false; message: string } {
  const { tokens, userId, utcDate, expectedBatchNumber } = params;
  const now = params.now ?? Date.now();

  if (!Array.isArray(tokens) || tokens.length !== DAILY_WATCH_RATE_CONFIG.adsPerBatch) {
    return {
      ok: false,
      message: `Please watch all ${DAILY_WATCH_RATE_CONFIG.adsPerBatch} ads before submitting your rating.`,
    };
  }

  const seenIndices = new Set<number>();
  const seenNonces = new Set<string>();

  for (const raw of tokens) {
    if (typeof raw !== "string") {
      return { ok: false, message: "Invalid ad session token." };
    }
    const payload = verifyWatchRateAdToken(raw, params.secret);
    if (!payload) {
      return { ok: false, message: "Invalid or forged ad verification token." };
    }
    if (payload.userId !== userId) {
      return { ok: false, message: "Unauthorized ad token ownership." };
    }
    if (payload.utcDate !== utcDate || payload.batchNumber !== expectedBatchNumber) {
      return { ok: false, message: "Ad batch session expired or out of sync. Please restart the batch." };
    }
    if (payload.adIndex < 1 || payload.adIndex > DAILY_WATCH_RATE_CONFIG.adsPerBatch) {
      return { ok: false, message: "Invalid ad step index." };
    }
    if (seenIndices.has(payload.adIndex) || seenNonces.has(payload.nonce)) {
      return { ok: false, message: "Duplicate ad completion detected." };
    }
    const ageMs = now - payload.startedAt;
    if (ageMs < DAILY_WATCH_RATE_CONFIG.minAdDurationMs) {
      return { ok: false, message: "One or more ads finished too quickly. Please wait for each ad to complete." };
    }
    if (ageMs > DAILY_WATCH_RATE_CONFIG.tokenMaxAgeMs) {
      return { ok: false, message: "Your ad batch expired. Please start a fresh batch." };
    }

    seenIndices.add(payload.adIndex);
    seenNonces.add(payload.nonce);
  }

  if (seenIndices.size !== DAILY_WATCH_RATE_CONFIG.adsPerBatch) {
    return { ok: false, message: "Incomplete ad batch." };
  }

  return { ok: true };
}
