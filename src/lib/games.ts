/**
 * In-House Games Configuration & Logic
 */
import crypto from "crypto";

export const MAX_SPINS_PER_DAY = 3;
export const MAX_SCRATCHES_PER_DAY = 3;
export const SCRATCH_SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes to scratch & claim

export interface WheelSegment {
  label: string;
  rewardType: "COINS" | "TICKETS";
  amount: number;
  weight: number;
}

export const WHEEL_SEGMENTS: readonly WheelSegment[] = [
  { label: "+15 Coins",   rewardType: "COINS",   amount: 15,  weight: 30 },
  { label: "+20 Tickets", rewardType: "TICKETS", amount: 20,  weight: 25 },
  { label: "+25 Coins",   rewardType: "COINS",   amount: 25,  weight: 20 },
  { label: "+10 Coins",   rewardType: "COINS",   amount: 10,  weight: 12 },
  { label: "+40 Tickets", rewardType: "TICKETS", amount: 40,  weight: 8 },
  { label: "+75 Coins",   rewardType: "COINS",   amount: 75,  weight: 4 },
  { label: "+50 Coins",   rewardType: "COINS",   amount: 50,  weight: 4 },
  { label: "JACKPOT 125", rewardType: "COINS",   amount: 125, weight: 1 },
] as const;

/**
 * Weighted random prize selection for Lucky Spin
 */
export function selectWeightedPrize(randomValue = Math.random()): { index: number; prize: WheelSegment } {
  const totalWeight = WHEEL_SEGMENTS.reduce((sum, s) => sum + s.weight, 0);
  let rand = randomValue * totalWeight;

  for (let i = 0; i < WHEEL_SEGMENTS.length; i++) {
    if (rand < WHEEL_SEGMENTS[i].weight) {
      return { index: i, prize: WHEEL_SEGMENTS[i] };
    }
    rand -= WHEEL_SEGMENTS[i].weight;
  }

  return { index: 0, prize: WHEEL_SEGMENTS[0] };
}

// ─────────────────────────────────────────────────────────────
// SCRATCH & WIN GAME LOGIC
// ─────────────────────────────────────────────────────────────
export interface ScratchPrize {
  label: string;
  rewardType: "COINS" | "TICKETS";
  amount: number;
  weight: number;
  symbol: string;
}

export const SCRATCH_PRIZES: readonly ScratchPrize[] = [
  { label: "15 Coins",    rewardType: "COINS",   amount: 15,  weight: 40, symbol: "💰" },
  { label: "25 Coins",    rewardType: "COINS",   amount: 25,  weight: 25, symbol: "🪙" },
  { label: "25 Tickets",  rewardType: "TICKETS", amount: 25,  weight: 20, symbol: "🎟️" },
  { label: "50 Coins",    rewardType: "COINS",   amount: 50,  weight: 10, symbol: "💎" },
  { label: "100 Coins",   rewardType: "COINS",   amount: 100, weight: 4,  symbol: "👑" },
  { label: "JACKPOT 125", rewardType: "COINS",   amount: 125, weight: 1,  symbol: "🏆" },
] as const;

export function selectWeightedScratchPrize(randomValue = Math.random()): ScratchPrize {
  const totalWeight = SCRATCH_PRIZES.reduce((sum, s) => sum + s.weight, 0);
  let rand = randomValue * totalWeight;

  for (let i = 0; i < SCRATCH_PRIZES.length; i++) {
    if (rand < SCRATCH_PRIZES[i].weight) {
      return SCRATCH_PRIZES[i];
    }
    rand -= SCRATCH_PRIZES[i].weight;
  }

  return SCRATCH_PRIZES[0];
}

/**
 * Signs a tamper-proof session token for Scratch Card with HMAC-SHA256
 */
export function signScratchSession(
  userId: string,
  prizeIndex: number,
  nonce: string,
  secret: string
): string {
  const payload = JSON.stringify({ userId, prizeIndex, nonce, createdAt: Date.now() });
  const b64Payload = Buffer.from(payload).toString("base64url");
  const hmac = crypto.createHmac("sha256", secret).update(b64Payload).digest("hex");
  return `${b64Payload}.${hmac}`;
}

export function verifyScratchSession(
  token: string,
  secret: string
): { userId: string; prizeIndex: number; nonce: string; createdAt: number } | null {
  try {
    const [b64Payload, receivedHmac] = token.split(".");
    if (!b64Payload || !receivedHmac) return null;

    const expectedHmac = crypto.createHmac("sha256", secret).update(b64Payload).digest("hex");
    if (
      !crypto.timingSafeEqual(
        Buffer.from(expectedHmac, "hex"),
        Buffer.from(receivedHmac, "hex")
      )
    ) {
      return null;
    }

    const json = JSON.parse(Buffer.from(b64Payload, "base64url").toString("utf8"));
    if (
      typeof json?.createdAt !== "number" ||
      Date.now() - json.createdAt > SCRATCH_SESSION_TTL_MS ||
      json.createdAt > Date.now() + 60_000
    ) {
      return null;
    }
    return json;
  } catch {
    return null;
  }
}

// ─────────────────────────────────────────────────────────────
// PROVABLY FAIR COIN FLIP LOGIC
// ─────────────────────────────────────────────────────────────
export function evaluateCoinFlip(serverSeed: string, clientSeed: string, nonce: number): "HEADS" | "TAILS" {
  const hash = crypto
    .createHmac("sha256", serverSeed)
    .update(`${clientSeed}:${nonce}`)
    .digest("hex");

  // Take the first 8 hex characters and calculate integer
  const sub = parseInt(hash.substring(0, 8), 16);
  // Standard 50/50 probability (with 0.49 house RTP or true 50/50)
  return sub % 2 === 0 ? "HEADS" : "TAILS";
}

// ─────────────────────────────────────────────────────────────
// TREASURE RUSH (PICK-A-CHEST) GAME LOGIC
// ─────────────────────────────────────────────────────────────
export const MAX_TREASURE_PLAYS_PER_DAY = 3;
export const TREASURE_CHEST_COUNT = 9; // 3x3 grid
export const TREASURE_SESSION_TTL_MS = 15 * 60 * 1000; // 15 minutes

export interface TreasurePrize {
  label: string;
  rewardType: "COINS" | "TICKETS";
  amount: number;
  weight: number;
  symbol: string;
  tier: "common" | "rare" | "epic" | "jackpot";
}

export const TREASURE_PRIZES: readonly TreasurePrize[] = [
  { label: "+15 Coins",   rewardType: "COINS",   amount: 15,  weight: 34, symbol: "🪙", tier: "common" },
  { label: "+20 Tickets", rewardType: "TICKETS", amount: 20,  weight: 22, symbol: "🎟️", tier: "common" },
  { label: "+30 Coins",   rewardType: "COINS",   amount: 30,  weight: 22, symbol: "💰", tier: "rare" },
  { label: "+55 Coins",   rewardType: "COINS",   amount: 55,  weight: 12, symbol: "💎", tier: "rare" },
  { label: "+90 Coins",   rewardType: "COINS",   amount: 90,  weight: 7,  symbol: "👑", tier: "epic" },
  { label: "JACKPOT 140", rewardType: "COINS",   amount: 140, weight: 3,  symbol: "🏆", tier: "jackpot" },
] as const;

export function selectWeightedTreasurePrize(randomValue = Math.random()): {
  index: number;
  prize: TreasurePrize;
} {
  const totalWeight = TREASURE_PRIZES.reduce((sum, p) => sum + p.weight, 0);
  let rand = randomValue * totalWeight;

  for (let i = 0; i < TREASURE_PRIZES.length; i++) {
    if (rand < TREASURE_PRIZES[i].weight) {
      return { index: i, prize: TREASURE_PRIZES[i] };
    }
    rand -= TREASURE_PRIZES[i].weight;
  }

  return { index: 0, prize: TREASURE_PRIZES[0] };
}

/**
 * Generates decoy chest previews for the unpicked chests after the user chooses one.
 */
export function generateTreasureBoard(
  pickedIndex: number,
  winningPrize: TreasurePrize
): TreasurePrize[] {
  const safePick = Math.max(0, Math.min(TREASURE_CHEST_COUNT - 1, pickedIndex));
  return Array.from({ length: TREASURE_CHEST_COUNT }, (_, idx) => {
    if (idx === safePick) return winningPrize;
    return selectWeightedTreasurePrize().prize;
  });
}

export function signTreasureSession(
  userId: string,
  nonce: string,
  secret: string
): string {
  const payload = JSON.stringify({ userId, nonce, createdAt: Date.now() });
  const b64Payload = Buffer.from(payload).toString("base64url");
  const hmac = crypto.createHmac("sha256", secret).update(b64Payload).digest("hex");
  return `${b64Payload}.${hmac}`;
}

export function verifyTreasureSession(
  token: string,
  secret: string
): { userId: string; nonce: string; createdAt: number } | null {
  try {
    const [b64Payload, receivedHmac] = token.split(".");
    if (!b64Payload || !receivedHmac) return null;

    const expectedHmac = crypto.createHmac("sha256", secret).update(b64Payload).digest("hex");
    const expectedBuf = Buffer.from(expectedHmac, "hex");
    const receivedBuf = Buffer.from(receivedHmac, "hex");
    if (
      expectedBuf.length !== receivedBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, receivedBuf)
    ) {
      return null;
    }

    const json = JSON.parse(Buffer.from(b64Payload, "base64url").toString("utf8"));
    if (
      typeof json?.userId !== "string" ||
      typeof json?.nonce !== "string" ||
      typeof json?.createdAt !== "number" ||
      Date.now() - json.createdAt > TREASURE_SESSION_TTL_MS ||
      json.createdAt > Date.now() + 60_000
    ) {
      return null;
    }
    return json;
  } catch {
    return null;
  }
}
