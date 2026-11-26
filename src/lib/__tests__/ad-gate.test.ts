import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  isGameAdGateEnabled,
  signGamePassToken,
  verifyAndConsumeGamePassToken,
} from "../ad-gate";

describe("Server-Side Arcade Ad Gate Pass Tokens", () => {
  const originalGateEnv = process.env.NEXT_PUBLIC_GATE_GAMES_WITH_ADS;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_GATE_GAMES_WITH_ADS;
  });

  afterEach(() => {
    if (originalGateEnv === undefined) {
      delete process.env.NEXT_PUBLIC_GATE_GAMES_WITH_ADS;
    } else {
      process.env.NEXT_PUBLIC_GATE_GAMES_WITH_ADS = originalGateEnv;
    }
  });

  it("enables ad gate by default unless explicitly set to 'false'", () => {
    expect(isGameAdGateEnabled()).toBe(true);
    process.env.NEXT_PUBLIC_GATE_GAMES_WITH_ADS = "true";
    expect(isGameAdGateEnabled()).toBe(true);
    process.env.NEXT_PUBLIC_GATE_GAMES_WITH_ADS = "false";
    expect(isGameAdGateEnabled()).toBe(false);
  });

  it("issues and verifies a valid single-use game pass token, then rejects replay", () => {
    const userId = "user_arcade_1";
    const token = signGamePassToken(userId);

    const firstCheck = verifyAndConsumeGamePassToken(token, userId);
    expect(firstCheck.valid).toBe(true);

    // Replaying the same token must fail
    const secondCheck = verifyAndConsumeGamePassToken(token, userId);
    expect(secondCheck.valid).toBe(false);
    expect(secondCheck.reason).toContain("already been used");
  });

  it("rejects missing, tampered, or cross-user game pass tokens", () => {
    expect(verifyAndConsumeGamePassToken(undefined, "user_1").valid).toBe(false);
    expect(verifyAndConsumeGamePassToken("invalid.token", "user_1").valid).toBe(false);

    const token = signGamePassToken("user_1");
    expect(verifyAndConsumeGamePassToken(token, "user_2").valid).toBe(false);

    const [payloadB64, hmac] = token.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({ userId: "user_2", issuedAt: Date.now(), nonce: "fake" })
    ).toString("base64url");
    expect(
      verifyAndConsumeGamePassToken(`${tamperedPayload}.${hmac}`, "user_2").valid
    ).toBe(false);

    // Also verify forged HMAC length check does not throw
    expect(
      verifyAndConsumeGamePassToken(`${payloadB64}.short`, "user_1").valid
    ).toBe(false);
  });
});
