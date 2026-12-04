import { describe, it, expect } from "vitest";
import {
  LEADERBOARD_PRIZES,
  getResetTimestamps,
} from "../../app/api/leaderboard/route";
import {
  getPreviousDayUTCRange,
  assignLeaderboardPrizes,
  buildLeaderboardTxWhere,
  TopEarnerCandidate,
} from "../leaderboard";

describe("Leaderboard Logic & Bonus Mechanics", () => {
  it("calculates accurate daily reset timestamp at upcoming midnight UTC", () => {
    const { dailyResetAt, dailyMsRemaining } = getResetTimestamps();
    const resetDate = new Date(dailyResetAt);

    expect(resetDate.getUTCHours()).toBe(0);
    expect(resetDate.getUTCMinutes()).toBe(0);
    expect(resetDate.getUTCSeconds()).toBe(0);
    expect(dailyMsRemaining).toBeGreaterThan(0);
    expect(dailyMsRemaining).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
  });

  it("configures tiered bonus rewards for top 10 positions", () => {
    expect(LEADERBOARD_PRIZES.length).toBe(10);

    const first = LEADERBOARD_PRIZES.find((p) => p.rank === 1);
    const second = LEADERBOARD_PRIZES.find((p) => p.rank === 2);
    const third = LEADERBOARD_PRIZES.find((p) => p.rank === 3);

    expect(first?.bonusCoins).toBe(500);
    expect(second?.bonusCoins).toBe(250);
    expect(third?.bonusCoins).toBe(100);

    const tenth = LEADERBOARD_PRIZES.find((p) => p.rank === 10);
    expect(tenth?.bonusCoins).toBe(25);
  });

  describe("getPreviousDayUTCRange", () => {
    it("returns previous day 00:00:00 to 23:59:59.999 UTC bounds", () => {
      const fixedDate = new Date("2026-11-25T14:30:00Z");
      const { start, end, dateString } = getPreviousDayUTCRange(fixedDate);

      expect(dateString).toBe("2026-11-24");
      expect(start.toISOString()).toBe("2026-11-24T00:00:00.000Z");
      expect(end.toISOString()).toBe("2026-11-24T23:59:59.999Z");
    });
  });

  describe("assignLeaderboardPrizes", () => {
    it("assigns tiered bonus coins correctly to top candidates", () => {
      const candidates: TopEarnerCandidate[] = [
        { userId: "u1", walletId: "w1", name: "Alice", coinsEarned: 5000 },
        { userId: "u2", walletId: "w2", name: "Bob", coinsEarned: 3500 },
        { userId: "u3", walletId: "w3", name: "Charlie", coinsEarned: 2000 },
        { userId: "u4", walletId: "w4", name: "Diana", coinsEarned: 1500 },
      ];

      const winners = assignLeaderboardPrizes(candidates);

      expect(winners.length).toBe(4);
      expect(winners[0].rank).toBe(1);
      expect(winners[0].bonusCoins).toBe(500);
      expect(winners[1].rank).toBe(2);
      expect(winners[1].bonusCoins).toBe(250);
      expect(winners[2].rank).toBe(3);
      expect(winners[2].bonusCoins).toBe(100);
      expect(winners[3].rank).toBe(4);
      expect(winners[3].bonusCoins).toBe(25);
    });

    it("filters out candidates with 0 earned coins", () => {
      const candidates: TopEarnerCandidate[] = [
        { userId: "u1", walletId: "w1", name: "Alice", coinsEarned: 500 },
        { userId: "u2", walletId: "w2", name: "Bob", coinsEarned: 0 },
      ];

      const winners = assignLeaderboardPrizes(candidates);
      expect(winners.length).toBe(1);
      expect(winners[0].userId).toBe("u1");
    });

    it("caps prizes to top 10 even if more candidates exist", () => {
      const candidates: TopEarnerCandidate[] = Array.from({ length: 15 }, (_, i) => ({
        userId: `u_${i}`,
        walletId: `w_${i}`,
        name: `User ${i}`,
        coinsEarned: 1000 - i * 10,
      }));

      const winners = assignLeaderboardPrizes(candidates);
      expect(winners.length).toBe(10);
      expect(winners[9].rank).toBe(10);
    });
  });

  describe("buildLeaderboardTxWhere", () => {
    it("excludes arcade_coinflip wagers while allowing null providers and requires ACTIVE users", () => {
      const start = new Date("2026-12-01T00:00:00Z");
      const where = buildLeaderboardTxWhere(start);

      expect(where.status).toBe("APPROVED");
      expect(where.wallet).toEqual({ user: { accountStatus: "ACTIVE" } });
      expect(where.OR).toEqual([
        { provider: null },
        { provider: { not: "arcade_coinflip" } },
      ]);
    });
  });
});
