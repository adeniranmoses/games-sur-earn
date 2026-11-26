import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { rateLimit, rateLimitExceededResponse } from "@/lib/rate-limit";
import { assertNoVpn } from "@/lib/fraud";
import crypto from "crypto";

function getQuestSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("NEXTAUTH_SECRET is required in production for secure token signing.");
    }
    return "dev_quest_fallback_secret_not_for_prod";
  }
  return secret;
}

function signVisitToken(userId: string, questId: string, timestamp: number): string {
  const secret = getQuestSecret();
  const payload = Buffer.from(JSON.stringify({ userId, questId, timestamp })).toString("base64url");
  const hmac = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${hmac}`;
}

function verifyVisitToken(token: string, expectedUserId: string, expectedQuestId: string): number | null {
  try {
    const [payloadB64, receivedHmac] = token.split(".");
    if (!payloadB64 || !receivedHmac) return null;
    const secret = getQuestSecret();
    const expectedHmac = crypto.createHmac("sha256", secret).update(payloadB64).digest("hex");
    if (!crypto.timingSafeEqual(Buffer.from(receivedHmac, "hex"), Buffer.from(expectedHmac, "hex"))) {
      return null;
    }
    const { userId, questId, timestamp } = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (userId !== expectedUserId || questId !== expectedQuestId || !timestamp) return null;
    return Number(timestamp);
  } catch {
    return null;
  }
}

// Cache to track task visit timestamps for click-through verification
const questClickCache = new Map<string, number>();

// Evict records older than 1 hour to prevent memory growth
if (typeof setInterval !== "undefined") {
  setInterval(() => {
    const now = Date.now();
    for (const [key, timestamp] of questClickCache.entries()) {
      if (now - timestamp > 60 * 60 * 1000) {
        questClickCache.delete(key);
      }
    }
  }, 10 * 60 * 1000);
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ message: "Please log in to claim quest rewards." }, { status: 401 });
    }

    const userId = (session.user as any).id as string;

    // Security: Block VPN/Proxy/Tor to prevent offerwall reward farming
    const vpnCheck = await assertNoVpn(req, "quest-claim");
    if (!vpnCheck.allowed) {
      return vpnCheck.errorResponse!;
    }

    // Security: Max 15 quest claim calls per minute per user to prevent scripted rapid-fire exploits
    const limit = rateLimit(`quest_claim:${userId}`, 15, 60 * 1000);
    if (!limit.success) {
      return rateLimitExceededResponse(limit);
    }
    const body = await req.json().catch(() => ({}));
    const { questId, action = "claim" } = body;

    if (!questId) {
      return NextResponse.json({ message: "Quest ID is required." }, { status: 400 });
    }

    const quest = await prisma.quest.findUnique({
      where: { id: questId },
    });

    if (!quest || !quest.isActive) {
      return NextResponse.json({ message: "Quest not found or no longer active." }, { status: 404 });
    }

    // ── Handle Action: VISIT (Record click timestamp for verification delay) ──
    if (action === "visit") {
      const visitNow = Date.now();
      questClickCache.set(`${userId}:${quest.id}`, visitNow);
      const visitToken = signVisitToken(userId, quest.id, visitNow);
      return NextResponse.json({
        message: `Task opened. Please wait 15 seconds before claiming your reward.`,
        questId: quest.id,
        visitToken,
      });
    }

    // Pre-fetch user + wallet OUTSIDE the transaction to reduce queries inside
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { wallet: true },
    });

    if (!user) {
      return NextResponse.json({ message: "User not found." }, { status: 404 });
    }

    // Security: Require email verification before distributing raffle tickets or coins
    if (!user.emailVerified) {
      return NextResponse.json(
        { message: "Please verify your email address to claim quest rewards." },
        { status: 403 }
      );
    }

    // Atomic claim execution
    const result = await prisma.$transaction(async (tx) => {
      const now = new Date();

      // ── Handle Daily Streak (Recurring) ──
      if (quest.isRecurring) {
        if (user.lastStreakClaimedAt) {
          const lastDate = new Date(user.lastStreakClaimedAt);
          // Calendar days since Unix epoch (UTC) to avoid forward drift
          const currentDayUtc = Math.floor(
            Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 86400000
          );
          const lastClaimDayUtc = Math.floor(
            Date.UTC(lastDate.getUTCFullYear(), lastDate.getUTCMonth(), lastDate.getUTCDate()) / 86400000
          );
          const daysDifference = currentDayUtc - lastClaimDayUtc;

          if (daysDifference === 0) {
            // Already claimed today (UTC)
            const nextMidnightUtc = new Date(
              Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0)
            );
            const hoursLeft = Math.max(
              1,
              Math.ceil((nextMidnightUtc.getTime() - now.getTime()) / (1000 * 60 * 60))
            );
            throw new Error(
              `Daily streak already claimed today! Resets at midnight UTC (in ~${hoursLeft}h).`
            );
          }

          // If claimed yesterday (daysDifference === 1), streak increments!
          // If missed 1 or more calendar days, streak restarts at 1.
          const nextStreak = daysDifference === 1 ? user.currentStreak + 1 : 1;
          const nextLongest = Math.max(user.longestStreak, nextStreak);

          // Credit coins to user's wallet
          let newAvailableCoins = user.wallet?.availableCoins ?? 0;
          if (user.wallet) {
            const updatedWallet = await tx.wallet.update({
              where: { id: user.wallet.id },
              data: {
                availableCoins: { increment: quest.rewardAmount },
                lifetimeEarnedCoins: { increment: quest.rewardAmount },
              },
            });
            newAvailableCoins = updatedWallet.availableCoins;

            // Record transaction in ledger
            await tx.walletTransaction.create({
              data: {
                walletId: user.wallet.id,
                type: "OFFER_REWARD",
                coins: quest.rewardAmount,
                status: "APPROVED",
                description: `Daily Streak Check-in Day ${nextStreak}`,
                referenceId: `STRK-${user.id}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
              },
            });
          }

          // Update user streak & record claim
          const updatedUser = await tx.user.update({
            where: { id: userId },
            data: {
              currentStreak: nextStreak,
              longestStreak: nextLongest,
              lastStreakClaimedAt: now,
            },
          });

          await tx.userQuest.create({
            data: {
              userId,
              questId: quest.id,
              rewardGranted: quest.rewardAmount,
              rewardType: quest.rewardType,
            },
          });

          return {
            updatedUser,
            newAvailableCoins,
            rewardType: quest.rewardType,
            rewardGranted: quest.rewardAmount,
            message: `🔥 Streak Day ${nextStreak} claimed! +${quest.rewardAmount} Coins added to your wallet!`,
          };
        } else {
          // First time claiming streak ever
          let newAvailableCoins = user.wallet?.availableCoins ?? 0;
          if (user.wallet) {
            const updatedWallet = await tx.wallet.update({
              where: { id: user.wallet.id },
              data: {
                availableCoins: { increment: quest.rewardAmount },
                lifetimeEarnedCoins: { increment: quest.rewardAmount },
              },
            });
            newAvailableCoins = updatedWallet.availableCoins;

            await tx.walletTransaction.create({
              data: {
                walletId: user.wallet.id,
                type: "OFFER_REWARD",
                coins: quest.rewardAmount,
                status: "APPROVED",
                description: "Daily Streak Check-in Day 1",
                referenceId: `STRK-${user.id}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
              },
            });
          }

          const updatedUser = await tx.user.update({
            where: { id: userId },
            data: {
              currentStreak: 1,
              longestStreak: Math.max(user.longestStreak, 1),
              lastStreakClaimedAt: now,
            },
          });

          await tx.userQuest.create({
            data: {
              userId,
              questId: quest.id,
              rewardGranted: quest.rewardAmount,
              rewardType: quest.rewardType,
            },
          });

          return {
            updatedUser,
            newAvailableCoins,
            rewardType: quest.rewardType,
            rewardGranted: quest.rewardAmount,
            message: `🔥 Daily Streak started! +${quest.rewardAmount} Coins added to your wallet!`,
          };
        }
      }

      // ── Handle One-Time Quests (Social / System) ──
      const alreadyClaimed = await tx.userQuest.findFirst({
        where: { userId, questId: quest.id },
      });

      if (alreadyClaimed) {
        throw new Error("You have already completed and claimed this quest.");
      }

      // Security: If the quest involves visiting an external URL (Twitter, Discord, etc.),
      // verify the user clicked it and waited at least 15 seconds.
      if (quest.actionUrl) {
        const cacheKey = `${userId}:${quest.id}`;
        let visitedAt = body.visitToken ? verifyVisitToken(body.visitToken, userId, quest.id) : null;
        if (!visitedAt) {
          visitedAt = questClickCache.get(cacheKey) ?? null;
        }

        if (!visitedAt) {
          throw new Error(`Please click "${quest.actionLabel}" to open the task link first.`);
        }

        const elapsedMs = Date.now() - visitedAt;
        const minRequiredMs = 15 * 1000;

        if (elapsedMs < minRequiredMs) {
          const waitSeconds = Math.ceil((minRequiredMs - elapsedMs) / 1000);
          throw new Error(`Task verification in progress. Please wait ${waitSeconds}s before claiming.`);
        }

        // Clean up cache entry on successful validation
        questClickCache.delete(cacheKey);
      }

      // If quest grants Tickets
      let updatedUser = user;
      if (quest.rewardType === "TICKETS") {
        updatedUser = await tx.user.update({
          where: { id: userId },
          data: {
            tickets: { increment: quest.rewardAmount },
          },
          include: { wallet: true },
        });
      }

      // If quest grants Coins
      let newAvailableCoins = user.wallet?.availableCoins ?? 0;
      if (quest.rewardType === "COINS" && user.wallet) {
        const updatedWallet = await tx.wallet.update({
          where: { id: user.wallet.id },
          data: {
            availableCoins: { increment: quest.rewardAmount },
            lifetimeEarnedCoins: { increment: quest.rewardAmount },
          },
        });
        newAvailableCoins = updatedWallet.availableCoins;

        await tx.walletTransaction.create({
          data: {
            walletId: user.wallet.id,
            type: "OFFER_REWARD",
            coins: quest.rewardAmount,
            status: "APPROVED",
            description: `Completed Quest: ${quest.title}`,
            referenceId: `QST-${user.id}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
          },
        });
      }

      // Record completion
      await tx.userQuest.create({
        data: {
          userId,
          questId: quest.id,
          rewardGranted: quest.rewardAmount,
          rewardType: quest.rewardType,
        },
      });

      return {
        updatedUser,
        newAvailableCoins,
        rewardType: quest.rewardType,
        rewardGranted: quest.rewardAmount,
        message: `🎉 Quest completed! +${quest.rewardDisplay} credited to your profile!`,
      };
    }, {
      maxWait: 15000,
      timeout: 30000,
    });

    return NextResponse.json({
      message: result.message,
      newTickets: result.updatedUser.tickets,
      currentStreak: result.updatedUser.currentStreak,
      newAvailableCoins: result.newAvailableCoins,
    });
  } catch (error: any) {
    console.error("Quest claim error:", error.message);
    return NextResponse.json({ message: error.message || "Failed to claim quest." }, { status: 400 });
  }
}
