import { describe, it, expect, vi, afterEach } from "vitest";
import crypto from "crypto";
import {
  BitLabsAdapter,
  normalizeBitLabsOffer,
  inferBitLabsOfferCategory,
} from "../providers/bitlabs";

describe("BitLabs Offers Integration", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("normalizes a BitLabs game offer with events and click_url", () => {
    const normalized = normalizeBitLabsOffer({
      id: "698523",
      anchor: "Mafia City: Level 15",
      description: "Build your mansion and reach Level 15.",
      requirements: "New users only. Reach Level 15 within 14 days.",
      things_to_know: "Tracking takes up to 1 hour.",
      disclaimer: "Presented by BitLabs.",
      click_url: "https://bitlabs.link/vc/abc/users/u1/offers/698523",
      categories: ["CPA", "Free"],
      app_metadata: {
        categories: ["Games", "Strategy"],
      },
      creatives: {
        images: {
          icon: "https://static.bitlabs.ai/offers/icons/698523.png",
          banner: "https://static.bitlabs.ai/offers/banners/698523.jpg",
        },
      },
      is_game: true,
      web_to_mobile: true,
      confirmation_time: "Confirms Instantly",
      events: [
        { id: "e1", name: "Complete Tutorial", points: "250", payable: true },
        { id: "e2", name: "Reach Level 15", points: "4250", payable: true },
        { id: "e3", name: "Internal Tracking", points: "0", payable: false },
      ],
      stats: {
        average_time_to_complete: "~4 days",
      },
    });

    expect(normalized).not.toBeNull();
    expect(normalized?.id).toBe("bitlabs-698523");
    expect(normalized?.externalOfferId).toBe("698523");
    expect(normalized?.provider).toBe("bitlabs");
    expect(normalized?.category).toBe("GAME");
    expect(normalized?.rewardCoins).toBe(4500);
    expect(normalized?.externalUrl).toBe(
      "https://bitlabs.link/vc/abc/users/u1/offers/698523"
    );
    expect(normalized?.iconUrl).toBe(
      "https://static.bitlabs.ai/offers/icons/698523.png"
    );
    expect(normalized?.device).toBe("MOBILE");
    expect(normalized?.events).toHaveLength(2);
  });

  it("rejects offers with unsafe or missing click_url or zero reward", () => {
    expect(
      normalizeBitLabsOffer({
        id: "bad1",
        anchor: "Broken Offer",
        click_url: "javascript:alert(1)",
        total_points: 500,
      })
    ).toBeNull();

    expect(
      normalizeBitLabsOffer({
        id: "bad2",
        anchor: "Zero Offer",
        click_url: "https://bitlabs.link/offer/2",
        total_points: 0,
      })
    ).toBeNull();
  });

  it("infers offer categories accurately", () => {
    expect(inferBitLabsOfferCategory({ is_game: true })).toBe("GAME");
    expect(inferBitLabsOfferCategory({ categories: ["Lead Gen", "Signup"] })).toBe("SIGNUP");
    expect(inferBitLabsOfferCategory({ categories: ["Video Ads"] })).toBe("VIDEO");
    expect(inferBitLabsOfferCategory({ categories: ["Survey"] })).toBe("SURVEY");
    expect(inferBitLabsOfferCategory({ categories: ["Utilities"] })).toBe("APP");
  });

  it("fetches live offers from BitLabs Client Offers API and filters private IP", async () => {
    process.env.BITLABS_APP_TOKEN = "token_live_abc";
    process.env.BITLABS_APP_SECRET = "secret_live_xyz";

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            offers: [
              {
                id: 101,
                anchor: "Dice Dreams",
                description: "Roll dice and build kingdoms.",
                click_url: "https://bitlabs.link/offers/101",
                total_points: 1800,
                is_game: true,
              },
            ],
          },
          error: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const adapter = new BitLabsAdapter();
    const result = await adapter.fetchOffers({
      userId: "user_42",
      limit: 20,
      clientIp: "127.0.0.1",
      userAgent: "Mozilla/5.0 Test",
    });

    expect(result.configured).toBe(true);
    expect(result.error).toBeUndefined();
    expect(result.offers).toHaveLength(1);
    expect(result.offers[0].title).toBe("Dice Dreams");
    expect(result.offers[0].rewardCoins).toBe(1800);

    const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
    const parsedUrl = new URL(String(calledUrl));
    expect(parsedUrl.origin + parsedUrl.pathname).toBe(
      "https://api.bitlabs.ai/v2/client/offers"
    );
    expect(parsedUrl.searchParams.get("limit")).toBe("20");
    expect(parsedUrl.searchParams.has("client_ip")).toBe(false);
    expect(parsedUrl.searchParams.get("client_user_agent")).toBe("Mozilla/5.0 Test");
    expect((calledInit?.headers as Record<string, string>)["X-Api-Token"]).toBe(
      "token_live_abc"
    );
    expect((calledInit?.headers as Record<string, string>)["X-User-Id"]).toBe("user_42");
  });

  it("handles BitLabs offer postbacks for PENDING and COMPLETED states", async () => {
    const secret = "offer_postback_secret_123";
    process.env.BITLABS_APP_TOKEN = "token_live_abc";
    process.env.BITLABS_APP_SECRET = secret;
    const adapter = new BitLabsAdapter();

    // 1. PENDING offer callback must verify signature and avoid crediting coins
    const pendingBase =
      "https://example.com/api/webhooks/bitlabs?uid=usr_9&val=4500&tx_id=tx_offer_1&type=PENDING&offer_id=698523&offer_name=Mafia+City";
    const pendingHash = crypto
      .createHmac("sha1", secret)
      .update(pendingBase)
      .digest("hex");
    const pendingRes = await adapter.verifyPostback(
      new URLSearchParams(new URL(`${pendingBase}&hash=${pendingHash}`).search),
      `${pendingBase}&hash=${pendingHash}`
    );
    expect(pendingRes.isValid).toBe(true);
    expect(pendingRes.event?.isPending).toBe(true);
    expect(pendingRes.event?.isOffer).toBe(true);
    expect(pendingRes.event?.coinsToAdd).toBe(0);

    // 2. COMPLETED offer callback credits OFFER_REWARD coins
    const completeBase =
      "https://example.com/api/webhooks/bitlabs?uid=usr_9&val=4500&tx_id=tx_offer_1&type=COMPLETE&offer_id=698523&offer_name=Mafia+City";
    const completeHash = crypto
      .createHmac("sha1", secret)
      .update(completeBase)
      .digest("hex");
    const completeRes = await adapter.verifyPostback(
      new URLSearchParams(new URL(`${completeBase}&hash=${completeHash}`).search),
      `${completeBase}&hash=${completeHash}`
    );
    expect(completeRes.isValid).toBe(true);
    expect(completeRes.event?.isPending).toBe(false);
    expect(completeRes.event?.isOffer).toBe(true);
    expect(completeRes.event?.coinsToAdd).toBe(4500);
    expect(completeRes.event?.offerTitle).toContain("Mafia City");
  });
});
