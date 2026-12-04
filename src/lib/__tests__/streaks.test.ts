import { describe, it, expect } from "vitest";
import {
  STREAK_CYCLE_REWARDS,
  getStreakRewardForDay,
  getStreakCycleState,
} from "../streaks";

describe("7-Day Daily Streak Cycle", () => {
  it("defines 7 days with Day 7 grand bonus (100 tickets + 500 coins)", () => {
    expect(STREAK_CYCLE_REWARDS).toHaveLength(7);
    const day1 = getStreakRewardForDay(1);
    expect(day1.tickets).toBe(10);
    expect(day1.coins).toBe(0);

    const day7 = getStreakRewardForDay(7);
    expect(day7.tickets).toBe(100);
    expect(day7.coins).toBe(500);
  });

  it("cycles cleanly past day 7 (day 8 -> day 1 reward, day 14 -> day 7 reward)", () => {
    expect(getStreakRewardForDay(8)).toEqual(getStreakRewardForDay(1));
    expect(getStreakRewardForDay(14)).toEqual(getStreakRewardForDay(7));
  });

  it("computes cycle grid state accurately before and after claim across cycles", () => {
    // New user ready to claim day 1
    expect(getStreakCycleState(0, true)).toEqual({ claimedInCycle: 0, todayTargetDay: 1 });
    // After claiming day 1
    expect(getStreakCycleState(1, false)).toEqual({ claimedInCycle: 1, todayTargetDay: null });
    // After claiming day 7 (all 7 checked)
    expect(getStreakCycleState(7, false)).toEqual({ claimedInCycle: 7, todayTargetDay: null });
    // Next day (streak=7, ready for day 8 -> starts new cycle at day 1)
    expect(getStreakCycleState(7, true)).toEqual({ claimedInCycle: 0, todayTargetDay: 1 });
    // After claiming day 8
    expect(getStreakCycleState(8, false)).toEqual({ claimedInCycle: 1, todayTargetDay: null });
  });
});
