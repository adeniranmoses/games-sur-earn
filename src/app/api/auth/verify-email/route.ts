import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { rateLimitAsync, getClientIp, rateLimitExceededResponse } from "@/lib/rate-limit";

async function verifyEmailToken(token: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const verificationRecord = await prisma.emailVerificationToken.findUnique({
    where: { token },
    include: { user: true },
  });

  if (!verificationRecord) {
    return {
      status: 400,
      body: { message: "Invalid or expired verification link. Please request a new one." },
    };
  }

  if (verificationRecord.expiresAt < new Date()) {
    await prisma.emailVerificationToken.delete({ where: { id: verificationRecord.id } }).catch(() => {});
    return {
      status: 400,
      body: { message: "This verification link has expired. Please request a new one." },
    };
  }

  if (verificationRecord.user.emailVerified) {
    return {
      status: 200,
      body: {
        message: "Your email is already verified! You can sign in to your account.",
        email: verificationRecord.user.email,
        alreadyVerified: true,
      },
    };
  }

  await prisma.$transaction(async (tx) => {
    // Atomically flip emailVerified from false -> true so concurrent requests cannot double-credit bonuses
    const claimed = await tx.user.updateMany({
      where: { id: verificationRecord.userId, emailVerified: false },
      data: { emailVerified: true },
    });

    if (claimed.count === 0) {
      return;
    }

    const verifiedUser = await tx.user.findUnique({
      where: { id: verificationRecord.userId },
      select: { referredById: true, id: true },
    });

    if (verifiedUser?.referredById) {
      const newUserWallet = await tx.wallet.findUnique({
        where: { userId: verifiedUser.id },
      });

      if (newUserWallet) {
        // 1. Credit the new user 500 coins (welcome bonus for using a referral)
        await tx.wallet.update({
          where: { id: newUserWallet.id },
          data: {
            availableCoins: { increment: 500 },
            lifetimeEarnedCoins: { increment: 500 },
          },
        });

        await tx.walletTransaction.create({
          data: {
            walletId: newUserWallet.id,
            type: "ADMIN_CREDIT",
            coins: 500,
            status: "APPROVED",
            description: "🎉 Welcome bonus — joined via referral link",
            referenceId: `WELCOME-${verifiedUser.id}`,
          },
        });

        // 2. Credit the referrer 250 coins (signup commission)
        const referrerWallet = await tx.wallet.findUnique({
          where: { userId: verifiedUser.referredById },
        });

        if (referrerWallet) {
          await tx.wallet.update({
            where: { id: referrerWallet.id },
            data: {
              availableCoins: { increment: 250 },
              lifetimeEarnedCoins: { increment: 250 },
            },
          });

          await tx.walletTransaction.create({
            data: {
              walletId: referrerWallet.id,
              type: "REFERRAL_REWARD",
              coins: 250,
              status: "APPROVED",
              description: "Referral signup bonus: new user verified their email",
              referenceId: `REFSIGN-${verifiedUser.id}`,
            },
          });
        }
      }
    }
  });

  return {
    status: 200,
    body: {
      message: "Email verified successfully! You can now access all earning and withdrawal features.",
      email: verificationRecord.user.email,
    },
  };
}

export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const limit = await rateLimitAsync(`verify_email_get:${ip}`, 20, 60 * 1000);
    if (!limit.success) {
      return rateLimitExceededResponse(limit);
    }

    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token");

    if (!token) {
      return NextResponse.json({ message: "Verification token is required." }, { status: 400 });
    }

    const result = await verifyEmailToken(token);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error: any) {
    console.error("Email verification error:", error);
    return NextResponse.json(
      { message: error?.message || "Failed to verify email. Please try again." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const limit = await rateLimitAsync(`verify_email_post:${ip}`, 10, 60 * 1000);
    if (!limit.success) {
      return rateLimitExceededResponse(limit);
    }

    const body = await req.json().catch(() => ({}));
    const { token } = body;

    if (!token) {
      return NextResponse.json({ message: "Verification token is required." }, { status: 400 });
    }

    const result = await verifyEmailToken(token);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error: any) {
    console.error("Email verification error:", error);
    return NextResponse.json(
      { message: error?.message || "Verification failed." },
      { status: 500 }
    );
  }
}
