import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { rateLimit, rateLimitAsync } from "../rate-limit";

describe("Rate Limiting Utility", () => {
  it("allows requests within the configured threshold", () => {
    const key = `test_limit_${Date.now()}`;
    const res1 = rateLimit(key, 3, 1000);
    const res2 = rateLimit(key, 3, 1000);

    expect(res1.success).toBe(true);
    expect(res1.remaining).toBe(2);

    expect(res2.success).toBe(true);
    expect(res2.remaining).toBe(1);
  });

  it("blocks requests that exceed the limit", () => {
    const key = `test_exceed_${Date.now()}`;
    rateLimit(key, 2, 5000);
    rateLimit(key, 2, 5000);

    // Third request should be blocked
    const res3 = rateLimit(key, 2, 5000);
    expect(res3.success).toBe(false);
    expect(res3.remaining).toBe(0);
    expect(res3.resetInSeconds).toBeGreaterThan(0);
  });

  it("resets and allows new requests after the window expires", async () => {
    const key = `test_window_${Date.now()}`;
    rateLimit(key, 1, 50); // 50ms window

    const blocked = rateLimit(key, 1, 50);
    expect(blocked.success).toBe(false);

    // Wait 60ms for window to lapse
    await new Promise((r) => setTimeout(r, 60));

    const refreshed = rateLimit(key, 1, 50);
    expect(refreshed.success).toBe(true);
  });

  describe("rateLimitAsync with distributed fallback", () => {
    const origUrl = process.env.UPSTASH_REDIS_REST_URL;
    const origToken = process.env.UPSTASH_REDIS_REST_TOKEN;

    beforeEach(() => {
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
    });

    afterEach(() => {
      if (origUrl) process.env.UPSTASH_REDIS_REST_URL = origUrl;
      if (origToken) process.env.UPSTASH_REDIS_REST_TOKEN = origToken;
      vi.restoreAllMocks();
    });

    it("falls back to in-memory rateLimit when Redis env vars are absent", async () => {
      const key = `test_async_fallback_${Date.now()}`;
      const res = await rateLimitAsync(key, 5, 1000);
      expect(res.success).toBe(true);
      expect(res.remaining).toBe(4);
    });

    it("uses Upstash Redis REST pipeline when configured", async () => {
      process.env.UPSTASH_REDIS_REST_URL = "https://fake-redis.upstash.io";
      process.env.UPSTASH_REDIS_REST_TOKEN = "fake_token";

      vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => [{ result: 1 }, { result: 1 }, { result: 60 }],
      } as any);

      const res = await rateLimitAsync("user_123", 5, 60000);
      expect(res.success).toBe(true);
      expect(res.remaining).toBe(4);
      expect(res.resetInSeconds).toBe(60);
    });

    it("blocks request if Upstash count exceeds limit", async () => {
      process.env.UPSTASH_REDIS_REST_URL = "https://fake-redis.upstash.io";
      process.env.UPSTASH_REDIS_REST_TOKEN = "fake_token";

      vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => [{ result: 6 }, { result: 1 }, { result: 45 }],
      } as any);

      const res = await rateLimitAsync("user_123", 5, 60000);
      expect(res.success).toBe(false);
      expect(res.remaining).toBe(0);
      expect(res.resetInSeconds).toBe(45);
    });
  });
});
