/**
 * Notification Creation Helper
 *
 * Call this from server-side routes/crons whenever a key event
 * should appear in the user's bell dropdown.
 *
 * Usage:
 *   await createNotification(tx, userId, {
 *     type: "RAFFLE_WIN",
 *     title: "🎉 You won a Raffle Prize!",
 *     message: "You claimed 250,000 Coins ($250) in the weekly raffle draw.",
 *     icon: "🏆",
 *     metadata: { coins: 250000, place: "1st Place" },
 *   });
 */

import { Prisma } from "@prisma/client";

type TransactionClient = Prisma.TransactionClient;

export type NotificationType =
  | "RAFFLE_WIN"
  | "LEADERBOARD_PRIZE"
  | "REDEMPTION_APPROVED"
  | "REDEMPTION_REJECTED"
  | "QUEST_REWARD"
  | "ADMIN_MESSAGE"
  | "GENERAL";

export interface CreateNotificationInput {
  type: NotificationType;
  title: string;
  message: string;
  icon?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Creates a Notification row for a user inside or outside a Prisma transaction.
 * Pass the Prisma transaction client `tx` when inside a $transaction block,
 * or the global `prisma` client when calling standalone.
 */
export async function createNotification(
  db: TransactionClient,
  userId: string,
  input: CreateNotificationInput
): Promise<void> {
  await db.notification.create({
    data: {
      userId,
      type: input.type,
      title: input.title,
      message: input.message,
      icon: input.icon ?? defaultIcon(input.type),
      metadata: input.metadata ? JSON.stringify(input.metadata) : undefined,
    },
  });
}

function defaultIcon(type: NotificationType): string {
  const icons: Record<NotificationType, string> = {
    RAFFLE_WIN:          "🏆",
    LEADERBOARD_PRIZE:   "🥇",
    REDEMPTION_APPROVED: "✅",
    REDEMPTION_REJECTED: "❌",
    QUEST_REWARD:        "🎯",
    ADMIN_MESSAGE:       "📢",
    GENERAL:             "🔔",
  };
  return icons[type] ?? "🔔";
}
