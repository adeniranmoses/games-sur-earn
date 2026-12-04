/**
 * 7-Day Daily Streak Reward Schedule
 *
 * Shared between /api/quests/claim (server) and QuestsClient (UI)
 * so displayed rewards and credited rewards always match.
 */

export interface StreakDayReward {
  day: number; // 1..7 within the current 7-day cycle
  tickets: number;
  coins: number;
  label: string;
  isGrand?: boolean;
}

export const STREAK_CYCLE_REWARDS: readonly StreakDayReward[] = [
  { day: 1, tickets: 10, coins: 0, label: "10 Tix" },
  { day: 2, tickets: 15, coins: 0, label: "15 Tix" },
  { day: 3, tickets: 20, coins: 0, label: "20 Tix" },
  { day: 4, tickets: 25, coins: 0, label: "25 Tix" },
  { day: 5, tickets: 30, coins: 0, label: "30 Tix" },
  { day: 6, tickets: 40, coins: 0, label: "40 Tix" },
  { day: 7, tickets: 100, coins: 500, label: "100 Tix + $0.50", isGrand: true },
] as const;

/**
 * Returns the reward for a given streak count (1-indexed).
 * Cycles every 7 consecutive days (Day 8 = Day 1 reward, Day 14 = Day 7 grand bonus).
 */
export function getStreakRewardForDay(streakDay: number): StreakDayReward {
  const safeDay = Math.max(1, Math.floor(streakDay));
  const index = (safeDay - 1) % STREAK_CYCLE_REWARDS.length;
  return STREAK_CYCLE_REWARDS[index];
}

/**
 * Computes which days in the 1..7 grid are already claimed and which day is today's claim target.
 */
export function getStreakCycleState(currentStreak: number, canClaimToday: boolean): {
  claimedInCycle: number;
  todayTargetDay: number | null;
} {
  const safeStreak = Math.max(0, Math.floor(currentStreak));

  if (canClaimToday) {
    const claimedInCycle = safeStreak % 7;
    return {
      claimedInCycle,
      todayTargetDay: claimedInCycle + 1,
    };
  }

  if (safeStreak === 0) {
    return { claimedInCycle: 0, todayTargetDay: null };
  }

  const claimedInCycle = ((safeStreak - 1) % 7) + 1;
  return {
    claimedInCycle,
    todayTargetDay: null,
  };
}
