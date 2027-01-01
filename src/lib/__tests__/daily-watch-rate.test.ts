import { describe, it, expect } from "vitest";
import {
  DAILY_WATCH_RATE_CONFIG,
  buildBatchReferenceId,
  signWatchRateAdToken,
  validateBatchTokens,
  verifyWatchRateAdToken,
} from "../daily-watch-rate";

const TEST_SECRET = "watch_rate_test_secret_123";

function makeBatchTokens(
  userId: string,
  utcDate: string,
  batchNumber: number,
  startedAt: number
): string[] {
  return [1, 2, 3, 4, 5].map((adIndex) =>
    signWatchRateAdToken(
      {
        userId,
        utcDate,
        batchNumber,
        adIndex,
        startedAt,
        nonce: `nonce_${batchNumber}_${adIndex}`,
      },
      TEST_SECRET
    )
  );
}

describe("Daily Watch & Rate Video Ads Task", () => {
  it("uses sustainable daily limits (4 batches x 5 ads = 20 ads/day)", () => {
    expect(DAILY_WATCH_RATE_CONFIG.maxDailyBatches).toBe(4);
    expect(DAILY_WATCH_RATE_CONFIG.adsPerBatch).toBe(5);
    expect(DAILY_WATCH_RATE_CONFIG.maxDailyAds).toBe(20);
    expect(DAILY_WATCH_RATE_CONFIG.coinsPerBatch).toBe(5);
    expect(DAILY_WATCH_RATE_CONFIG.ticketsPerBatch).toBe(1);
  });

  it("builds unique per-user per-day per-batch reference IDs", () => {
    expect(buildBatchReferenceId("usr_1", "2027-01-01", 1)).toBe(
      "DAILY-RATE-usr_1-2027-01-01-B1"
    );
    expect(buildBatchReferenceId("usr_1", "2027-01-01", 4)).toBe(
      "DAILY-RATE-usr_1-2027-01-01-B4"
    );
  });

  it("accepts a valid 5-ad batch after minimum duration", () => {
    const now = Date.now();
    const tokens = makeBatchTokens("usr_1", "2027-01-01", 1, now - 10_000);
    const result = validateBatchTokens({
      tokens,
      userId: "usr_1",
      utcDate: "2027-01-01",
      expectedBatchNumber: 1,
      now,
      secret: TEST_SECRET,
    });
    expect(result).toEqual({ ok: true });
  });

  it("rejects forged, premature, duplicate, or incomplete batches", () => {
    const now = Date.now();
    const valid = makeBatchTokens("usr_1", "2027-01-01", 1, now - 10_000);

    // Incomplete
    expect(
      validateBatchTokens({
        tokens: valid.slice(0, 4),
        userId: "usr_1",
        utcDate: "2027-01-01",
        expectedBatchNumber: 1,
        now,
        secret: TEST_SECRET,
      }).ok
    ).toBe(false);

    // Duplicate token
    expect(
      validateBatchTokens({
        tokens: [...valid.slice(0, 4), valid[0]],
        userId: "usr_1",
        utcDate: "2027-01-01",
        expectedBatchNumber: 1,
        now,
        secret: TEST_SECRET,
      }).ok
    ).toBe(false);

    // Premature (only 1s elapsed)
    const premature = makeBatchTokens("usr_1", "2027-01-01", 1, now - 1_000);
    expect(
      validateBatchTokens({
        tokens: premature,
        userId: "usr_1",
        utcDate: "2027-01-01",
        expectedBatchNumber: 1,
        now,
        secret: TEST_SECRET,
      }).ok
    ).toBe(false);

    // Wrong user
    expect(
      validateBatchTokens({
        tokens: valid,
        userId: "usr_2",
        utcDate: "2027-01-01",
        expectedBatchNumber: 1,
        now,
        secret: TEST_SECRET,
      }).ok
    ).toBe(false);

    // Tampered token
    expect(verifyWatchRateAdToken(`${valid[0]}x`, TEST_SECRET)).toBeNull();
  });
});
