/**
 * Community Raffle Utilities and Prize Distribution Logic
 */

export interface RafflePrize {
  place: string;
  coins: number;
  valueUsd: number;
  badge: string;
}

export const RAFFLE_PRIZES: RafflePrize[] = [
  { place: "1st Place", coins: 250000, valueUsd: 250, badge: "🥇 Grand Prize" },
  { place: "2nd Place", coins: 100000, valueUsd: 100, badge: "🥈 Runner Up" },
  { place: "3rd Place", coins: 50000,  valueUsd: 50,  badge: "🥉 3rd Place" },
  { place: "4th Place", coins: 15000,  valueUsd: 15,  badge: "🎖️ Top 10 Bonus" },
  { place: "5th Place", coins: 15000,  valueUsd: 15,  badge: "🎖️ Top 10 Bonus" },
  { place: "6th Place", coins: 15000,  valueUsd: 15,  badge: "🎖️ Top 10 Bonus" },
  { place: "7th Place", coins: 15000,  valueUsd: 15,  badge: "🎖️ Top 10 Bonus" },
  { place: "8th Place", coins: 15000,  valueUsd: 15,  badge: "🎖️ Top 10 Bonus" },
  { place: "9th Place", coins: 15000,  valueUsd: 15,  badge: "🎖️ Top 10 Bonus" },
  { place: "10th Place", coins: 15000, valueUsd: 15,  badge: "🎖️ Top 10 Bonus" },
];

export interface RaffleCandidate {
  id: string;
  name?: string | null;
  tickets: number;
}

export interface RaffleWinnerSelection {
  userId: string;
  name: string;
  place: string;
  coins: number;
  ticketsHeld: number;
}

/**
 * Calculates the end of the current UTC month (last day at 23:59:59.999 UTC)
 */
export function getNextDrawDateUTC(from: Date = new Date()): Date {
  const year = from.getUTCFullYear();
  const month = from.getUTCMonth();
  const endOfCurrentMonth = new Date(Date.UTC(year, month + 1, 0, 23, 59, 59, 999));

  if (from.getTime() >= endOfCurrentMonth.getTime()) {
    return new Date(Date.UTC(year, month + 2, 0, 23, 59, 59, 999));
  }

  return endOfCurrentMonth;
}

/**
 * Ticket-weighted random selection without replacement.
 * Each eligible user can win at most one prize per draw round.
 */
export function selectRaffleWinners(
  candidates: RaffleCandidate[],
  prizes: RafflePrize[] = RAFFLE_PRIZES,
  randomFn: () => number = Math.random
): RaffleWinnerSelection[] {
  // Only users with positive tickets are eligible
  const pool = candidates
    .filter((c) => c.tickets > 0)
    .map((c) => ({ ...c }));

  const winners: RaffleWinnerSelection[] = [];

  for (const prize of prizes) {
    if (pool.length === 0) break;

    const totalTickets = pool.reduce((acc, curr) => acc + curr.tickets, 0);
    if (totalTickets <= 0) break;

    // Pick a point along cumulative ticket weights
    const target = randomFn() * totalTickets;
    let runningSum = 0;
    let selectedIndex = 0;

    for (let i = 0; i < pool.length; i++) {
      runningSum += pool[i].tickets;
      if (runningSum >= target) {
        selectedIndex = i;
        break;
      }
    }

    const selected = pool[selectedIndex];
    winners.push({
      userId: selected.id,
      name: selected.name || "Anonymous Winner",
      place: prize.place,
      coins: prize.coins,
      ticketsHeld: selected.tickets,
    });

    // Remove candidate so one user cannot win multiple places in the same draw
    pool.splice(selectedIndex, 1);
  }

  return winners;
}
