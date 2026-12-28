/**
 * Server-Side Arcade Ad Gate Pass Tokens
 *
 * Prevents bypassing the GameAdGateModal on the client by requiring a
 * short-lived, single-use, HMAC-SHA256 signed pass token issued by
 * /api/ads/watch after watching an ad.
 */

import crypto from "crypto";
import { prisma } from "./prisma";

const GAME_PASS_TTL_MS = 5 * 60 * 1000; // 5 minutes to use the pass after ad finishes

// In-memory replay protection for single-use game pass tokens
const usedGamePassNonces = new Map<string, number>();

if (typeof setInterval !== "undefined") {
  setInterval(() => {
    const now = Date.now();
    for (const [nonce, expiresAt] of usedGamePassNonces.entries()) {
      if (now > expiresAt) {
        usedGamePassNonces.delete(nonce);
      }
    }
  }, 5 * 60 * 1000).unref?.();
}

function getGameGateSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("NEXTAUTH_SECRET is required in production for game ad gate verification.");
    }
    return "dev_game_gate_fallback_secret_not_for_prod";
  }
  return secret;
}

export function isGameAdGateEnabled(): boolean {
  return process.env.NEXT_PUBLIC_GATE_GAMES_WITH_ADS !== "false";
}

export function signGamePassToken(userId: string): string {
  const secret = getGameGateSecret();
  const issuedAt = Date.now();
  const nonce = crypto.randomBytes(16).toString("hex");
  const data = `gamepass:${userId}:${issuedAt}:${nonce}`;
  const hmac = crypto.createHmac("sha256", secret).update(data).digest("hex");
  const payload = Buffer.from(
    JSON.stringify({ userId, issuedAt, nonce })
  ).toString("base64url");
  return `${payload}.${hmac}`;
}

export function verifyAndConsumeGamePassToken(
  token: string | undefined | null,
  expectedUserId: string
): { valid: boolean; reason?: string; nonce?: string } {
  if (!token || typeof token !== "string") {
    return { valid: false, reason: "Please watch the sponsor ad to unlock this game." };
  }

  try {
    const [payloadB64, receivedHmac] = token.split(".");
    if (!payloadB64 || !receivedHmac) {
      return { valid: false, reason: "Invalid ad pass token format." };
    }

    const payloadStr = Buffer.from(payloadB64, "base64url").toString("utf8");
    const parsed = JSON.parse(payloadStr);
    const { userId, issuedAt, nonce } = parsed;

    if (!userId || typeof issuedAt !== "number" || !nonce) {
      return { valid: false, reason: "Malformed ad pass token." };
    }

    if (userId !== expectedUserId) {
      return { valid: false, reason: "Ad pass token does not belong to your account." };
    }

    const secret = getGameGateSecret();
    const expectedData = `gamepass:${userId}:${issuedAt}:${nonce}`;
    const expectedHmac = crypto
      .createHmac("sha256", secret)
      .update(expectedData)
      .digest("hex");

    const receivedBuf = Buffer.from(receivedHmac, "hex");
    const expectedBuf = Buffer.from(expectedHmac, "hex");
    if (
      receivedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(receivedBuf, expectedBuf)
    ) {
      return { valid: false, reason: "Invalid ad pass signature." };
    }

    if (Date.now() - issuedAt > GAME_PASS_TTL_MS) {
      return { valid: false, reason: "Ad pass expired. Please watch a quick ad to continue." };
    }

    if (usedGamePassNonces.has(nonce)) {
      return { valid: false, reason: "This ad pass has already been used." };
    }

    usedGamePassNonces.set(nonce, issuedAt + GAME_PASS_TTL_MS);
    return { valid: true, nonce };
  } catch {
    return { valid: false, reason: "Failed to verify ad pass token." };
  }
}

/**
 * Persistent DB-backed replay check for serverless deployments (e.g. Vercel)
 * where in-memory Maps are not shared across instances.
 */
export async function verifyAndConsumeGamePassTokenPersistent(
  token: string | undefined | null,
  expectedUserId: string
): Promise<{ valid: boolean; reason?: string }> {
  const check = verifyAndConsumeGamePassToken(token, expectedUserId);
  if (!check.valid || !check.nonce) {
    return check;
  }

  const nonceKey = `gamepass:${check.nonce}`;
  try {
    const claimed = await prisma.$transaction(
      async (tx) => {
        const existing = await tx.auditLog.findFirst({
          where: {
            userId: expectedUserId,
            action: "GAME_PASS_CONSUMED",
            details: nonceKey,
          },
          select: { id: true },
        });

        if (existing) {
          return false;
        }

        await tx.auditLog.create({
          data: {
            userId: expectedUserId,
            action: "GAME_PASS_CONSUMED",
            details: nonceKey,
          },
        });

        return true;
      },
      {
        isolationLevel: "Serializable",
        maxWait: 15000,
        timeout: 30000,
      }
    );

    if (!claimed) {
      return { valid: false, reason: "This ad pass has already been used." };
    }

    return { valid: true };
  } catch (err: any) {
    if (err?.code === "P2034") {
      return { valid: false, reason: "This ad pass has already been used." };
    }
    throw err;
  }
}
