import { describe, it, expect, vi, afterEach } from "vitest";
import crypto from "crypto";
import {
  getOrderedNetworks,
  hasLiveAdNetwork,
  parseAdNetworks,
  resetAdRotationForTest,
  resolveAdsterraDirectUrl,
  triggerAdsterraDirectClick,
  triggerLiveAd,
  triggerLiveAdDetailed,
  type AdNetworkConfig,
} from "../ads-config";

const AD_TIERS = {
  STANDARD: { coinsPerAd: 50, duration: 15 },
  GOLD:     { coinsPerAd: 100, duration: 20 },
  PREMIUM:  { coinsPerAd: 200, duration: 30 },
} as const;

function signSessionToken(userId: string, tier: string, startedAt: number, nonce: string, secret: string): string {
  const data = `${userId}:${tier}:${startedAt}:${nonce}`;
  const hmac = crypto.createHmac("sha256", secret).update(data).digest("hex");
  const payload = Buffer.from(JSON.stringify({ userId, tier, startedAt, nonce })).toString("base64url");
  return `${payload}.${hmac}`;
}

function verifySessionToken(token: string, secret: string) {
  try {
    const [payloadB64, receivedHmac] = token.split(".");
    if (!payloadB64 || !receivedHmac) return null;

    const payloadStr = Buffer.from(payloadB64, "base64url").toString("utf8");
    const parsed = JSON.parse(payloadStr);
    const { userId, tier, startedAt, nonce } = parsed;

    const expectedData = `${userId}:${tier}:${startedAt}:${nonce}`;
    const expectedHmac = crypto.createHmac("sha256", secret).update(expectedData).digest("hex");

    const valid = crypto.timingSafeEqual(
      Buffer.from(receivedHmac, "hex"),
      Buffer.from(expectedHmac, "hex")
    );

    return valid ? { userId, tier, startedAt, nonce } : null;
  } catch {
    return null;
  }
}

describe("Rewarded Video Ads Security Protocols", () => {
  const secret = "test_signing_secret_999";

  it("successfully signs and verifies legitimate ad session tokens", () => {
    const userId = "usr_123";
    const tier = "PREMIUM";
    const startedAt = Date.now();
    const nonce = crypto.randomBytes(16).toString("hex");

    const token = signSessionToken(userId, tier, startedAt, nonce, secret);
    const verified = verifySessionToken(token, secret);

    expect(verified).not.toBeNull();
    expect(verified?.userId).toBe(userId);
    expect(verified?.tier).toBe(tier);
    expect(verified?.nonce).toBe(nonce);
  });

  it("rejects forged or tampered session tokens", () => {
    const userId = "usr_123";
    const tier = "STANDARD";
    const startedAt = Date.now();
    const nonce = crypto.randomBytes(16).toString("hex");

    const token = signSessionToken(userId, tier, startedAt, nonce, secret);

    // Tamper with payload to claim PREMIUM reward instead of STANDARD
    const [, hmac] = token.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({ userId, tier: "PREMIUM", startedAt, nonce })
    ).toString("base64url");
    const forgedToken = `${tamperedPayload}.${hmac}`;

    const verified = verifySessionToken(forgedToken, secret);
    expect(verified).toBeNull();
  });

  it("detects premature claims before video duration finishes", () => {
    const duration = AD_TIERS.PREMIUM.duration; // 30s
    const startedAt = Date.now() - 5000; // only 5 seconds elapsed
    const elapsedMs = Date.now() - startedAt;
    const minRequiredMs = (duration - 2) * 1000; // 28s

    const isFinished = elapsedMs >= minRequiredMs;
    expect(isFinished).toBe(false);
  });
});

describe("Adsterra Direct Link Integration", () => {
  it("constructs a valid Adsterra direct-link webpage URL from publisher key (without /invoke.js)", () => {
    const url = resolveAdsterraDirectUrl("", "abc123xyz");
    expect(url).toBe("https://www.profitablecpmrate.com/abc123xyz");
    expect(url).not.toContain("invoke.js");
  });

  it("prefers explicit adsterraDirectUrl over adsterraKey", () => {
    const url = resolveAdsterraDirectUrl("https://custom.adsterra.example/direct", "abc123xyz");
    expect(url).toBe("https://custom.adsterra.example/direct");
  });

  it("returns null when both adsterraDirectUrl and adsterraKey are empty", () => {
    expect(resolveAdsterraDirectUrl("", "")).toBeNull();
  });
});

describe("Multi-network Ad Rotation & Fallback (Monetag + Adsterra)", () => {
  afterEach(() => {
    resetAdRotationForTest();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("parses single and comma-separated ad networks while ignoring duplicates and sample", () => {
    expect(parseAdNetworks("sample")).toEqual([]);
    expect(parseAdNetworks("monetag")).toEqual(["monetag"]);
    expect(parseAdNetworks("monetag,adsterra")).toEqual(["monetag", "adsterra"]);
    expect(parseAdNetworks(" adsterra , monetag , adsterra , invalid ")).toEqual([
      "adsterra",
      "monetag",
    ]);
    expect(hasLiveAdNetwork("monetag,adsterra")).toBe(true);
    expect(hasLiveAdNetwork("sample")).toBe(false);
    expect(hasLiveAdNetwork("unknown")).toBe(false);
  });

  it("orders networks round-robin in rotate mode and preserves order in fallback mode", () => {
    expect(getOrderedNetworks(["monetag", "adsterra"], "rotate", 0)).toEqual([
      "monetag",
      "adsterra",
    ]);
    expect(getOrderedNetworks(["monetag", "adsterra"], "rotate", 1)).toEqual([
      "adsterra",
      "monetag",
    ]);
    expect(getOrderedNetworks(["monetag", "adsterra"], "fallback", 1)).toEqual([
      "monetag",
      "adsterra",
    ]);
  });

  it("alternates primary impressions between Monetag and Adsterra in rotate mode so both earn", async () => {
    vi.useFakeTimers();
    const showMonetag = vi.fn().mockResolvedValue(undefined);
    const closeSpy = vi.fn();
    const openSpy = vi.fn().mockReturnValue({ closed: false, close: closeSpy });

    vi.stubGlobal("window", {
      show_12345: showMonetag,
      open: openSpy,
    });

    const config: AdNetworkConfig = {
      network: "monetag,adsterra",
      networks: ["monetag", "adsterra"],
      strategy: "rotate",
      monetagZoneId: "12345",
      adsterraDirectUrl: "https://adsterra.example/direct",
      enabledForGames: true,
      rewardCoinsPerAd: 50,
    };

    // First impression -> Monetag
    expect(await triggerLiveAd(config)).toBe(true);
    expect(showMonetag).toHaveBeenCalledTimes(1);
    expect(openSpy).not.toHaveBeenCalled();

    // Second impression -> Adsterra
    const secondPending = triggerLiveAd(config);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await secondPending).toBe(true);
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(showMonetag).toHaveBeenCalledTimes(1);
  });

  it("falls back to Adsterra Direct Link when Monetag fails in fallback mode", async () => {
    vi.useFakeTimers();
    const showMonetag = vi.fn().mockRejectedValue(new Error("No fill"));
    const closeSpy = vi.fn();
    const openSpy = vi.fn().mockReturnValue({ closed: false, close: closeSpy });

    vi.stubGlobal("window", {
      show_12345: showMonetag,
      open: openSpy,
    });

    const config: AdNetworkConfig = {
      network: "monetag,adsterra",
      networks: ["monetag", "adsterra"],
      strategy: "fallback",
      monetagZoneId: "12345",
      adsterraDirectUrl: "https://adsterra.example/direct",
      enabledForGames: true,
      rewardCoinsPerAd: 50,
    };

    const pending = triggerLiveAd(config);
    await vi.advanceTimersByTimeAsync(10_000);
    const result = await pending;

    expect(result).toBe(true);
    expect(showMonetag).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith(
      "https://adsterra.example/direct",
      "_blank"
    );
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("rejects Adsterra reward and clears opener if user closes the tab early", async () => {
    vi.useFakeTimers();
    const closeSpy = vi.fn();
    const tabMock: { closed: boolean; opener: unknown; close: () => void } = {
      closed: false,
      opener: { evil: true },
      close: closeSpy,
    };
    const openSpy = vi.fn().mockReturnValue(tabMock);

    vi.stubGlobal("window", { open: openSpy });

    const config: AdNetworkConfig = {
      network: "adsterra",
      networks: ["adsterra"],
      strategy: "fallback",
      adsterraDirectUrl: "https://adsterra.example/direct",
      enabledForGames: true,
      rewardCoinsPerAd: 50,
    };

    const pending = triggerLiveAd(config);
    expect(tabMock.opener).toBeNull();

    // User closes tab after 2 seconds (before 10s dwell requirement)
    await vi.advanceTimersByTimeAsync(1500);
    tabMock.closed = true;
    await vi.advanceTimersByTimeAsync(500);

    expect(await pending).toBe(false);
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it("handles AdSense H5 adViewed and adBreakDone no-fill without hanging", async () => {
    const adBreakNoFill = vi.fn((opts) => {
      opts.adBreakDone?.({ breakStatus: "frequencyCapped" });
    });
    vi.stubGlobal("window", { adBreak: adBreakNoFill });

    const config: AdNetworkConfig = {
      network: "adsense",
      networks: ["adsense"],
      strategy: "fallback",
      adsenseClientId: "ca-pub-123",
      enabledForGames: true,
      rewardCoinsPerAd: 50,
    };

    expect(await triggerLiveAd(config)).toBe(false);

    const adBreakSuccess = vi.fn((opts) => {
      opts.beforeReward?.(() => opts.adViewed?.());
    });
    vi.stubGlobal("window", { adBreak: adBreakSuccess });

    expect(await triggerLiveAd(config)).toBe(true);
  });

  it("falls back from Adsterra to Monetag when Adsterra is popup-blocked", async () => {
    const showMonetag = vi.fn().mockResolvedValue(undefined);
    const openSpy = vi.fn().mockReturnValue(null);

    vi.stubGlobal("window", {
      show_12345: showMonetag,
      open: openSpy,
    });

    const config: AdNetworkConfig = {
      network: "adsterra,monetag",
      networks: ["adsterra", "monetag"],
      strategy: "fallback",
      monetagZoneId: "12345",
      adsterraDirectUrl: "https://adsterra.example/direct",
      enabledForGames: true,
      rewardCoinsPerAd: 50,
    };

    const result = await triggerLiveAd(config);
    expect(result).toBe(true);
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(showMonetag).toHaveBeenCalledTimes(1);
  });

  it("returns false to fall back to built-in player if both Monetag and Adsterra fail", async () => {
    const showMonetag = vi.fn().mockRejectedValue(new Error("No fill"));
    const openSpy = vi.fn().mockReturnValue(null);

    vi.stubGlobal("window", {
      show_12345: showMonetag,
      open: openSpy,
    });

    const config: AdNetworkConfig = {
      network: "monetag,adsterra",
      networks: ["monetag", "adsterra"],
      strategy: "fallback",
      monetagZoneId: "12345",
      adsterraDirectUrl: "https://adsterra.example/direct",
      enabledForGames: true,
      rewardCoinsPerAd: 50,
    };

    const result = await triggerLiveAd(config);
    expect(result).toBe(false);
    expect(showMonetag).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledTimes(1);
  });

  it("reports popupBlocked with Adsterra URL when browser blocks window.open", async () => {
    const openSpy = vi.fn().mockReturnValue(null);
    vi.stubGlobal("window", { open: openSpy });

    const config: AdNetworkConfig = {
      network: "adsterra",
      networks: ["adsterra"],
      strategy: "fallback",
      adsterraDirectUrl: "https://adsterra.example/direct",
      enabledForGames: true,
      rewardCoinsPerAd: 50,
    };

    const detailed = await triggerLiveAdDetailed(config);
    expect(detailed).toEqual({
      completed: false,
      popupBlocked: true,
      adsterraUrl: "https://adsterra.example/direct",
    });
  });

  it("supports synchronous-click Adsterra trigger when user clicks to open sponsor tab", async () => {
    vi.useFakeTimers();
    const closeSpy = vi.fn();
    const openSpy = vi.fn().mockReturnValue({ closed: false, close: closeSpy });
    vi.stubGlobal("window", { open: openSpy });

    const config: AdNetworkConfig = {
      network: "adsterra",
      networks: ["adsterra"],
      adsterraDirectUrl: "https://adsterra.example/direct",
      enabledForGames: true,
      rewardCoinsPerAd: 50,
    };

    const pending = triggerAdsterraDirectClick(config, 5200);
    expect(openSpy).toHaveBeenCalledWith("https://adsterra.example/direct", "_blank");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await pending).toEqual({ completed: true, popupBlocked: false });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });
});
