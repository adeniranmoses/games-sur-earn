/**
 * GET /api/notifications
 *
 * Returns the user's 15 most recent notifications from the persistent
 * Notification table. Falls back to the last 8 WalletTransaction records
 * (formatted as notification items) when the user has no saved notifications
 * yet — ensuring a useful bell dropdown even before explicit events are created.
 *
 * PATCH /api/notifications
 *
 * Marks all unread notifications as read for the authenticated user.
 */

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";

// Maps WalletTransaction type → display metadata (used for fallback items)
const TX_TYPE_META: Record<string, { icon: string; label: string; positive: boolean }> = {
  OFFER_REWARD:       { icon: "🎮", label: "Offer Completed",     positive: true  },
  SURVEY_REWARD:      { icon: "📋", label: "Survey Completed",    positive: true  },
  REFERRAL_REWARD:    { icon: "👥", label: "Referral Commission", positive: true  },
  VIDEO_AD_REWARD:    { icon: "📺", label: "Ad Reward",           positive: true  },
  WITHDRAWAL_RESERVE: { icon: "💳", label: "Withdrawal Requested",positive: false },
  WITHDRAWAL_PAID:    { icon: "✅", label: "Payout Sent",         positive: false },
  WITHDRAWAL_REFUND:  { icon: "↩️",  label: "Coins Refunded",     positive: true  },
  ADMIN_CREDIT:       { icon: "⚡", label: "Bonus Credit",        positive: true  },
  ADMIN_DEBIT:        { icon: "⚠️", label: "Admin Adjustment",   positive: false },
  REVERSAL:           { icon: "🔄", label: "Coins Reversed",      positive: false },
};

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const userId = (session.user as any).id as string;

    // 1. Fetch persistent notifications (gracefully skip if table is not yet pushed)
    let persistedNotifications: Array<{
      id: string;
      type: string;
      title: string;
      message: string;
      icon: string;
      isRead: boolean;
      metadata: string | null;
      createdAt: Date;
    }> = [];

    try {
      persistedNotifications = await prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 15,
        select: {
          id: true,
          type: true,
          title: true,
          message: true,
          icon: true,
          isRead: true,
          metadata: true,
          createdAt: true,
        },
      });
    } catch (err: any) {
      // P2021: Table does not exist yet in DB — fall back to ledger notifications
      if (err?.code !== "P2021") {
        throw err;
      }
    }

    const persistedItems = persistedNotifications.map((n) => {
      let coins = 0;
      if (n.metadata) {
        try {
          const meta = JSON.parse(n.metadata) as Record<string, unknown>;
          const rawCoins = meta.coins ?? meta.coinsRefunded ?? meta.bonusCoins ?? 0;
          if (typeof rawCoins === "number" && Number.isFinite(rawCoins)) {
            coins = Math.abs(Math.round(rawCoins));
          }
        } catch {
          // Ignore malformed metadata JSON
        }
      }

      return {
        id: n.id,
        icon: n.icon,
        label: n.title,
        description: n.message,
        coins,
        positive: n.type !== "REDEMPTION_REJECTED",
        isRead: n.isRead,
        createdAt: n.createdAt.toISOString(),
      };
    });

    const persistedTypes = new Set(persistedNotifications.map((n) => n.type));

    // 2. Also fetch recent wallet transactions so activity stays visible alongside persisted alerts
    const transactions = await prisma.walletTransaction.findMany({
      where: { wallet: { userId } },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        type: true,
        provider: true,
        coins: true,
        description: true,
        createdAt: true,
      },
    });

    const ledgerItems = transactions
      .filter((tx) => {
        if (persistedTypes.has("RAFFLE_WIN") && tx.provider === "community_raffle") return false;
        if (persistedTypes.has("LEADERBOARD_PRIZE") && tx.provider === "leaderboard_payout") return false;
        if (persistedTypes.has("REDEMPTION_APPROVED") && tx.type === "WITHDRAWAL_PAID") return false;
        if (persistedTypes.has("REDEMPTION_REJECTED") && tx.type === "WITHDRAWAL_REFUND") return false;
        return true;
      })
      .map((tx) => {
        const meta = TX_TYPE_META[tx.type] ?? { icon: "💰", label: tx.type, positive: true };
        return {
          id: `tx-${tx.id}`,
          icon: meta.icon,
          label: meta.label,
          description: tx.description,
          coins: tx.coins,
          positive: meta.positive,
          isRead: true, // Treat ledger-based items as already read
          createdAt: tx.createdAt.toISOString(),
        };
      });

    const notifications = [...persistedItems, ...ledgerItems]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 15);

    const unreadCount = persistedNotifications.filter((n) => !n.isRead).length;
    return NextResponse.json({ notifications, unreadCount });
  } catch (error: any) {
    console.error("[Notifications GET] Error:", error.message);
    return NextResponse.json({ message: "Failed to load notifications." }, { status: 500 });
  }
}

export async function PATCH() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const userId = (session.user as any).id as string;

    try {
      const result = await prisma.notification.updateMany({
        where: { userId, isRead: false },
        data: { isRead: true },
      });

      return NextResponse.json({ markedRead: result.count });
    } catch (err: any) {
      if (err?.code === "P2021") {
        return NextResponse.json({ markedRead: 0 });
      }
      throw err;
    }
  } catch (error: any) {
    console.error("[Notifications PATCH] Error:", error.message);
    return NextResponse.json({ message: "Failed to mark notifications as read." }, { status: 500 });
  }
}
