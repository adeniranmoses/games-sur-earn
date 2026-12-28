import { describe, it, expect, afterEach } from "vitest";
import crypto from "crypto";
import { LootablyAdapter } from "../providers/lootably";
import { MonlixAdapter } from "../providers/monlix";
import { TimeWallAdapter } from "../providers/timewall";

describe("Additional Offerwall Adapters (Lootably, Monlix, TimeWall)", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("Lootably builds launch URL and verifies SHA-256 credit & reversal postbacks", async () => {
    process.env.LOOTABLY_PLACEMENT_ID = "plc_123";
    process.env.LOOTABLY_POSTBACK_SECRET = "loot_secret";
    const adapter = new LootablyAdapter();

    expect(adapter.isConfigured()).toBe(true);
    expect(adapter.generateLaunchUrl("u1")).toBe(
      "https://wall.lootably.com/?placementID=plc_123&sid=u1"
    );

    const hash = crypto
      .createHash("sha256")
      .update("u11.2.3.42.501500loot_secret")
      .digest("hex");

    const ok = await adapter.verifyPostback(
      new URLSearchParams({
        userID: "u1",
        transactionID: "tx_l1",
        ip: "1.2.3.4",
        revenue: "2.50",
        currencyReward: "1500",
        status: "1",
        offerName: "Monopoly GO",
        hash,
      })
    );
    expect(ok.isValid).toBe(true);
    expect(ok.event?.coinsToAdd).toBe(1500);
    expect(ok.event?.isReversal).toBe(false);

    const bad = await adapter.verifyPostback(
      new URLSearchParams({
        userID: "u1",
        transactionID: "tx_l2",
        ip: "1.2.3.4",
        revenue: "2.50",
        currencyReward: "1500",
        status: "1",
        hash: "deadbeef",
      })
    );
    expect(bad.isValid).toBe(false);
  });

  it("Monlix builds launch URL and verifies secret/MD5 postbacks", async () => {
    process.env.MONLIX_APP_ID = "mx_app_1";
    process.env.MONLIX_SECRET_KEY = "mx_secret";
    const adapter = new MonlixAdapter();

    expect(adapter.isConfigured()).toBe(true);
    expect(adapter.generateLaunchUrl("u2")).toBe(
      "https://offers.monlix.com/?appid=mx_app_1&userid=u2"
    );

    const md5Hash = crypto.createHash("md5").update("u2mx_secret").digest("hex");
    const ok = await adapter.verifyPostback(
      new URLSearchParams({
        userId: "u2",
        transactionId: "tx_m1",
        rewardValue: "800",
        status: "1",
        hash: md5Hash,
      })
    );
    expect(ok.isValid).toBe(true);
    expect(ok.event?.coinsToAdd).toBe(800);
    expect(ok.event?.isReversal).toBe(false);

    const rev = await adapter.verifyPostback(
      new URLSearchParams({
        userId: "u2",
        transactionId: "tx_m2",
        rewardValue: "800",
        status: "2",
        secretKey: "mx_secret",
      })
    );
    expect(rev.isValid).toBe(true);
    expect(rev.event?.isReversal).toBe(true);
  });

  it("TimeWall builds launch URL and verifies SHA-256 postbacks", async () => {
    process.env.TIMEWALL_SITE_ID = "tw_site_9";
    process.env.TIMEWALL_SECRET_KEY = "tw_secret";
    const adapter = new TimeWallAdapter();

    expect(adapter.isConfigured()).toBe(true);
    expect(adapter.generateLaunchUrl("u3")).toBe(
      "https://timewall.io/users/login?oid=tw_site_9&uid=u3"
    );

    const hash = crypto
      .createHash("sha256")
      .update("u30.50tw_secret")
      .digest("hex");

    const ok = await adapter.verifyPostback(
      new URLSearchParams({
        userID: "u3",
        transactionID: "tx_t1",
        revenue: "0.50",
        currencyAmount: "300",
        type: "credit",
        hash,
      })
    );
    expect(ok.isValid).toBe(true);
    expect(ok.event?.coinsToAdd).toBe(300);
    expect(ok.event?.isReversal).toBe(false);

    const rev = await adapter.verifyPostback(
      new URLSearchParams({
        userID: "u3",
        transactionID: "tx_t2",
        revenue: "0.50",
        currencyAmount: "300",
        type: "chargeback",
        hash,
      })
    );
    expect(rev.isValid).toBe(true);
    expect(rev.event?.isReversal).toBe(true);
  });
});
