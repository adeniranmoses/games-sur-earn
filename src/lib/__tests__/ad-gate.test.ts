import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  isGameAdGateEnabled,
  signGamePassToken,
  verifyAndConsumeGamePassToken,
  verifyAndConsumeGamePassTokenPersistent,
} from "../ad-gate";
import { prisma } from "../prisma";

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
    vi.restoreAllMocks();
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

  describe("verifyAndConsumeGamePassTokenPersistent", () => {
    it("persists consumed nonce to database auditLog and blocks DB replays", async () => {
      const userId = "user_persisted_1";
      const token = signGamePassToken(userId);

      // Mock prisma.$transaction + prisma.auditLog to simulate database persistence
      const auditLogMap = new Set<string>();

      const auditLogMock = {
        findFirst: vi.fn((args: any) => {
          const key = args.where.details;
          if (auditLogMap.has(key)) {
            return Promise.resolve({ id: "log_123" });
          }
          return Promise.resolve(null);
        }),
        create: vi.fn((args: any) => {
          auditLogMap.add(args.data.details);
          return Promise.resolve({ id: "log_created" });
        }),
      };

      vi.spyOn(prisma, "$transaction").mockImplementation((async (fn: any) => {
        return fn({ auditLog: auditLogMock });
      }) as any);

      // First consumption succeeds
      const check1 = await verifyAndConsumeGamePassTokenPersistent(token, userId);
      expect(check1.valid).toBe(true);

      // Second consumption with the same token is blocked by persistence
      const check2 = await verifyAndConsumeGamePassTokenPersistent(token, userId);
      expect(check2.valid).toBe(false);
      expect(check2.reason).toContain("already been used");
    });

    it("rejects concurrent replay when Serializable transaction throws P2034", async () => {
      const userId = "user_persisted_2";
      const token = signGamePassToken(userId);

      vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(
        Object.assign(new Error("Serialization failure"), { code: "P2034" })
      );

      const check = await verifyAndConsumeGamePassTokenPersistent(token, userId);
      expect(check.valid).toBe(false);
      expect(check.reason).toContain("already been used");
    });
  });
});
