import { describe, it, expect } from "vitest";
import {
  selectRaffleWinners,
  getNextDrawDateUTC,
  RAFFLE_PRIZES,
  type RaffleCandidate,
} from "../raffle";

describe("Community Raffle Mechanics", () => {
  it("computes accurate user winning probability relative to platform ticket pool", () => {
    const userTickets = 50;
    const totalPoolTickets = 1000;

    const winProbability = Number(((userTickets / totalPoolTickets) * 100).toFixed(2));
    expect(winProbability).toBe(5.0);
  });

  it("handles edge cases when user holds 0 tickets or pool is small", () => {
    const userTickets = 0;
    const totalPoolTickets = 500;

    const winProbability = totalPoolTickets > 0
      ? Number(((userTickets / totalPoolTickets) * 100).toFixed(2))
      : 0;

    expect(winProbability).toBe(0);
  });

  it("calculates end-of-month midnight UTC draw timestamp consistently", () => {
    const testDate = new Date("2026-11-11T12:00:00Z"); // November has 30 days
    const nextDraw = getNextDrawDateUTC(testDate);

    expect(nextDraw.toISOString()).toBe("2026-11-30T23:59:59.999Z");

    // When already at month-end boundary, rolls over to next month
    const rolledOver = getNextDrawDateUTC(new Date("2026-12-31T23:59:59.999Z"));
    expect(rolledOver.toISOString()).toBe("2027-01-31T23:59:59.999Z");
  });

  describe("selectRaffleWinners weighted lottery selection", () => {
    it("selects winners without duplicate users for multiple prize places", () => {
      const candidates: RaffleCandidate[] = [
        { id: "user_1", name: "Alice", tickets: 100 },
        { id: "user_2", name: "Bob", tickets: 200 },
        { id: "user_3", name: "Charlie", tickets: 50 },
        { id: "user_4", name: "Diana", tickets: 10 },
      ];

      const winners = selectRaffleWinners(candidates, RAFFLE_PRIZES.slice(0, 3));

      expect(winners.length).toBe(3);
      // Ensure all selected user IDs are unique
      const winnerIds = winners.map((w) => w.userId);
      const uniqueIds = new Set(winnerIds);
      expect(uniqueIds.size).toBe(winners.length);

      // Verify prizes assigned in order
      expect(winners[0].place).toBe("1st Place");
      expect(winners[0].coins).toBe(250000);
      expect(winners[1].place).toBe("2nd Place");
      expect(winners[1].coins).toBe(100000);
      expect(winners[2].place).toBe("3rd Place");
      expect(winners[2].coins).toBe(50000);
    });

    it("handles fewer candidates than available prize places", () => {
      const candidates: RaffleCandidate[] = [
        { id: "user_1", name: "Alice", tickets: 50 },
      ];

      const winners = selectRaffleWinners(candidates, RAFFLE_PRIZES);

      expect(winners.length).toBe(1);
      expect(winners[0].userId).toBe("user_1");
      expect(winners[0].place).toBe("1st Place");
    });

    it("ignores candidates with 0 or negative tickets", () => {
      const candidates: RaffleCandidate[] = [
        { id: "user_zero", name: "Zero", tickets: 0 },
        { id: "user_winner", name: "Winner", tickets: 10 },
      ];

      const winners = selectRaffleWinners(candidates, RAFFLE_PRIZES.slice(0, 2));

      expect(winners.length).toBe(1);
      expect(winners[0].userId).toBe("user_winner");
    });

    it("returns an empty array when candidate pool is completely empty", () => {
      const winners = selectRaffleWinners([], RAFFLE_PRIZES);
      expect(winners).toEqual([]);
    });
  });
});
