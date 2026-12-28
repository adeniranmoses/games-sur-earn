import { describe, it, expect } from "vitest";
import crypto from "crypto";
import {
  selectWeightedScratchPrize,
  signScratchSession,
  verifyScratchSession,
  evaluateCoinFlip,
  SCRATCH_PRIZES,
  SCRATCH_SESSION_TTL_MS,
  MAX_TREASURE_PLAYS_PER_DAY,
  TREASURE_CHEST_COUNT,
  TREASURE_PRIZES,
  TREASURE_SESSION_TTL_MS,
  selectWeightedTreasurePrize,
  generateTreasureBoard,
  signTreasureSession,
  verifyTreasureSession,
} from "../games";

describe("Arcade Games & Provably Fair Logic", () => {
  const secret = "test_game_signing_secret_999";

  it("selects valid scratch prizes under 150 based on weighted probability", () => {
    const prize = selectWeightedScratchPrize(0.01);
    expect(prize).toBeDefined();
    expect(prize.amount).toBeGreaterThan(0);
    expect(SCRATCH_PRIZES.some((p) => p.label === prize.label)).toBe(true);
    SCRATCH_PRIZES.forEach((p) => {
      expect(p.amount).toBeLessThan(150);
    });
  });

  it("signs and verifies valid scratch card sessions", () => {
    const userId = "usr_scratch_123";
    const prizeIndex = 2; // 50 Tickets
    const nonce = "test_nonce_abc";

    const token = signScratchSession(userId, prizeIndex, nonce, secret);
    const decoded = verifyScratchSession(token, secret);

    expect(decoded).not.toBeNull();
    expect(decoded?.userId).toBe(userId);
    expect(decoded?.prizeIndex).toBe(prizeIndex);
    expect(decoded?.nonce).toBe(nonce);
  });

  it("rejects tampered scratch card session tokens", () => {
    const userId = "usr_scratch_123";
    const prizeIndex = 0; // 50 Coins
    const nonce = "test_nonce_abc";

    const token = signScratchSession(userId, prizeIndex, nonce, secret);
    const [, hmac] = token.split(".");

    // Forger tries to replace prizeIndex 0 with JACKPOT (index 5)
    const forgedPayload = Buffer.from(
      JSON.stringify({ userId, prizeIndex: 5, nonce, createdAt: Date.now() })
    ).toString("base64url");
    const tamperedToken = `${forgedPayload}.${hmac}`;

    const decoded = verifyScratchSession(tamperedToken, secret);
    expect(decoded).toBeNull();
  });

  it("rejects expired scratch card session tokens", () => {
    const payload = JSON.stringify({
      userId: "usr_scratch_123",
      prizeIndex: 0,
      nonce: "expired_nonce",
      createdAt: Date.now() - SCRATCH_SESSION_TTL_MS - 1000,
    });
    const b64Payload = Buffer.from(payload).toString("base64url");
    const hmac = crypto.createHmac("sha256", secret).update(b64Payload).digest("hex");
    expect(verifyScratchSession(`${b64Payload}.${hmac}`, secret)).toBeNull();
  });

  it("evaluates provably fair coin flips deterministically", () => {
    const serverSeed = "mock_server_seed_deterministic";
    const clientSeed = "mock_client_seed_123";
    const nonce = 100;

    const outcome1 = evaluateCoinFlip(serverSeed, clientSeed, nonce);
    const outcome2 = evaluateCoinFlip(serverSeed, clientSeed, nonce);

    // Deterministic: Same seeds and nonce must always produce the identical outcome
    expect(outcome1).toBe(outcome2);
    expect(["HEADS", "TAILS"]).toContain(outcome1);
  });

  it("validates Treasure Rush prize odds, board generation, and session tokens", () => {
    expect(MAX_TREASURE_PLAYS_PER_DAY).toBe(3);
    expect(TREASURE_CHEST_COUNT).toBe(9);
    TREASURE_PRIZES.forEach((p) => {
      expect(p.amount).toBeGreaterThan(0);
      expect(p.amount).toBeLessThan(150);
    });

    const { index, prize } = selectWeightedTreasurePrize(0.5);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(index).toBeLessThan(TREASURE_PRIZES.length);
    expect(prize).toEqual(TREASURE_PRIZES[index]);

    const board = generateTreasureBoard(4, prize);
    expect(board).toHaveLength(TREASURE_CHEST_COUNT);
    expect(board[4]).toEqual(prize);

    const token = signTreasureSession("usr_treasure_1", "nonce_xyz", secret);
    const decoded = verifyTreasureSession(token, secret);
    expect(decoded?.userId).toBe("usr_treasure_1");
    expect(decoded?.nonce).toBe("nonce_xyz");

    // Reject tampered signature
    const [payloadB64, hmac] = token.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({ userId: "usr_hacker", nonce: "nonce_xyz", createdAt: Date.now() })
    ).toString("base64url");
    expect(verifyTreasureSession(`${tamperedPayload}.${hmac}`, secret)).toBeNull();
    expect(verifyTreasureSession(`${payloadB64}.bad`, secret)).toBeNull();

    // Reject expired session token
    const expiredPayload = Buffer.from(
      JSON.stringify({
        userId: "usr_treasure_1",
        nonce: "expired_nonce",
        createdAt: Date.now() - TREASURE_SESSION_TTL_MS - 1000,
      })
    ).toString("base64url");
    const expiredHmac = crypto.createHmac("sha256", secret).update(expiredPayload).digest("hex");
    expect(verifyTreasureSession(`${expiredPayload}.${expiredHmac}`, secret)).toBeNull();
  });
});
