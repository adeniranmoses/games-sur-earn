import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { rateLimitAsync, getClientIp, rateLimitExceededResponse } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    // Rate limit: max 5 password reset submissions per 15 minutes per IP
    const limit = await rateLimitAsync(`reset_password:${ip}`, 5, 15 * 60 * 1000);
    if (!limit.success) {
      return rateLimitExceededResponse(limit);
    }

    const body = await req.json().catch(() => ({}));
    const { email, code, token, newPassword } = body;

    const resetToken = (code || token)?.toString().trim();

    if (!resetToken) {
      return NextResponse.json({ message: "Verification code or reset token is required." }, { status: 400 });
    }

    if (!newPassword || typeof newPassword !== "string" || newPassword.length < 8) {
      return NextResponse.json(
        { message: "New password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    // Find the token record: 6-digit OTP codes must always be scoped to an email address;
    // token-only lookup is only permitted for long cryptographic link tokens (>= 32 chars).
    let resetRecord = null;
    if (email && typeof email === "string" && email.trim().length > 0) {
      const normalizedEmail = email.toLowerCase().trim();
      const user = await prisma.user.findUnique({
        where: { email: normalizedEmail },
      });

      if (user) {
        resetRecord = await prisma.passwordResetToken.findFirst({
          where: {
            userId: user.id,
            token: resetToken,
          },
          include: { user: true },
        });
      }
    } else if (resetToken.length >= 32) {
      resetRecord = await prisma.passwordResetToken.findUnique({
        where: { token: resetToken },
        include: { user: true },
      });
    } else {
      return NextResponse.json(
        { message: "Email address is required when resetting with a 6-digit code." },
        { status: 400 }
      );
    }

    if (!resetRecord) {
      return NextResponse.json(
        { message: "Invalid or expired verification code. Please request a new one." },
        { status: 400 }
      );
    }

    if (resetRecord.expiresAt < new Date()) {
      await prisma.passwordResetToken.delete({ where: { id: resetRecord.id } }).catch(() => {});
      return NextResponse.json(
        { message: "This verification code has expired. Please request a new one." },
        { status: 400 }
      );
    }

    // Hash the new password with strong salt rounds
    const newPasswordHash = await bcrypt.hash(newPassword, 12);

    // Atomically update password and delete used tokens
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: resetRecord.userId },
        data: {
          passwordHash: newPasswordHash,
        },
      });

      await tx.passwordResetToken.deleteMany({
        where: { userId: resetRecord.userId },
      });
    });

    // Add audit log asynchronously
    prisma.auditLog.create({
      data: {
        userId: resetRecord.userId,
        action: "PASSWORD_RESET_COMPLETED",
        ipAddress: ip,
        details: JSON.stringify({ resetAt: new Date().toISOString() }),
      },
    }).catch((err) => console.error("Audit log error:", err));

    return NextResponse.json({
      message: "Password reset successful! You can now log in with your new password.",
    });
  } catch (error: any) {
    console.error("Password reset error:", error);
    return NextResponse.json(
      { message: error?.message || "Failed to reset password. Please try again." },
      { status: 500 }
    );
  }
}
