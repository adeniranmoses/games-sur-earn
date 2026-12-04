import nodemailer, { type Transporter } from "nodemailer";

/**
 * Transactional Email Service
 * Supports:
 *   1. Gmail SMTP (via nodemailer and 16-character Google App Password) — No domain required!
 *   2. Resend API (via native fetch) — When custom domain is verified
 *   3. Console Mock — Safe fallback when neither is configured
 */

interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

let smtpTransporter: Transporter | null = null;

function getSmtpTransporter() {
  const smtpUser = process.env.SMTP_USER || process.env.GMAIL_USER;
  const smtpPass = (process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");

  if (!smtpUser || !smtpPass) return null;

  if (!smtpTransporter) {
    smtpTransporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });
  }

  return { transporter: smtpTransporter, user: smtpUser };
}

export async function sendEmail({ to, subject, html, text }: SendEmailParams): Promise<{ success: boolean; id?: string; error?: string }> {
  // ── 1. Priority: Gmail SMTP (No domain required, delivers to any inbox) ──
  const smtp = getSmtpTransporter();
  if (smtp) {
    try {
      const fromEmail = process.env.EMAIL_FROM || `GamesSurEarn <${smtp.user}>`;
      const plainText = text || html.replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim();

      const info = await smtp.transporter.sendMail({
        from: fromEmail,
        to,
        subject,
        html,
        text: plainText,
      });

      console.log(`[EMAIL] Dispatched via Gmail SMTP to "${to}" (Message ID: ${info.messageId})`);
      return { success: true, id: info.messageId };
    } catch (smtpError: any) {
      console.error("[EMAIL] Gmail SMTP failed:", smtpError.message);
      return { success: false, error: smtpError.message };
    }
  }

  // ── 2. Secondary: Resend API (When custom domain is configured) ──
  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.EMAIL_FROM || "GamesSurEarn <noreply@gamessurearn.com>";

  if (!apiKey) {
    // Development / Sandbox mode: Log cleanly to console so developer is never blocked
    console.log("\n=======================================================");
    console.log("📨 [MOCK EMAIL DISPATCH] (No SMTP_PASS or RESEND_API_KEY configured)");
    console.log(`➡️  To: ${to}`);
    console.log(`📌 Subject: ${subject}`);
    console.log("-------------------------------------------------------");
    if (text) {
      console.log(text);
    } else {
      const plain = html.replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim();
      console.log(plain);
    }
    console.log("=======================================================\n");

    return { success: true, id: `mock-${Date.now()}` };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject,
        html,
        text,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      if (typeof data?.message === "string" && data.message.includes("testing emails to your own email address")) {
        console.warn(
          `\n⚠️ [RESEND TEST DOMAIN RESTRICTION]: Resend's free "onboarding@resend.dev" only sends to the email address you registered your Resend account with.\n` +
          `➡️ Intended recipient: ${to}\n` +
          `💡 Tip: You can now use your Gmail App Password in .env (SMTP_PASS="xxxx xxxx xxxx xxxx") to deliver directly to any user inbox without a domain!\n`
        );
      } else {
        console.error("Resend API error:", data);
      }
      return { success: false, error: data?.message || "Failed to send email" };
    }

    return { success: true, id: data.id };
  } catch (error: any) {
    console.error("Email dispatch failed:", error.message);
    return { success: false, error: error.message };
  }
}

/**
 * Sends an email verification link
 */
export async function sendVerificationEmail(email: string, name: string, token: string): Promise<boolean> {
  const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:3000";
  const verifyUrl = `${baseUrl}/verify-email?token=${token}`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <title>Verify your email - GamesSurEarn</title>
      </head>
      <body style="background-color: #09090b; color: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; padding: 40px 20px; margin: 0;">
        <table align="center" border="0" cellpadding="0" cellspacing="0" style="max-width: 560px; width: 100%; background-color: #12141a; border: 1px solid #27272a; border-radius: 16px; overflow: hidden; padding: 32px;">
          <tr>
            <td style="text-align: center; padding-bottom: 24px;">
              <div style="display: inline-block; width: 44px; height: 44px; line-height: 44px; border-radius: 12px; background: linear-gradient(135deg, #6366f1, #a855f7); color: #ffffff; font-weight: bold; font-size: 22px;">R</div>
              <h1 style="color: #ffffff; font-size: 22px; font-weight: 800; margin: 16px 0 6px 0; letter-spacing: -0.5px;">Confirm Your Email</h1>
              <p style="color: #a1a1aa; font-size: 14px; margin: 0;">Welcome to GamesSurEarn, ${name}!</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 12px 0 24px 0; color: #d4d4d8; font-size: 14px; line-height: 24px;">
              Please verify your email address to unlock instant coin redemptions, gift card payouts, and daily streak rewards.
            </td>
          </tr>
          <tr>
            <td style="text-align: center; padding: 12px 0 28px 0;">
              <a href="${verifyUrl}" style="background-color: #6366f1; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 9999px; font-weight: 700; font-size: 14px; display: inline-block; box-shadow: 0 4px 14px rgba(99, 102, 241, 0.35);">
                Verify My Email Address
              </a>
            </td>
          </tr>
          <tr>
            <td style="border-top: 1px solid #27272a; padding-top: 20px; color: #71717a; font-size: 12px; line-height: 18px;">
              If the button doesn't work, copy and paste this link in your browser:<br>
              <a href="${verifyUrl}" style="color: #818cf8; word-break: break-all;">${verifyUrl}</a>
              <br><br>
              This link will expire in <strong>24 hours</strong>. If you did not create an account, you can safely ignore this email.
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;

  const text = `Hi ${name},\n\nPlease verify your email for GamesSurEarn by visiting this link:\n${verifyUrl}\n\nThis link will expire in 24 hours.`;

  const result = await sendEmail({
    to: email,
    subject: "Verify your GamesSurEarn account",
    html,
    text,
  });

  return result.success;
}

/**
 * Sends a 6-digit password reset verification code (OTP)
 */
export async function sendPasswordResetOtp(email: string, name: string, code: string): Promise<boolean> {
  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <title>Password Reset Code - GamesSurEarn</title>
      </head>
      <body style="background-color: #09090b; color: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; padding: 40px 20px; margin: 0;">
        <table align="center" border="0" cellpadding="0" cellspacing="0" style="max-width: 520px; width: 100%; background-color: #12141a; border: 1px solid #27272a; border-radius: 20px; overflow: hidden; padding: 36px;">
          <tr>
            <td style="text-align: center; padding-bottom: 20px;">
              <div style="display: inline-block; width: 50px; height: 50px; line-height: 50px; border-radius: 14px; background: linear-gradient(135deg, #6366f1, #a855f7); color: #ffffff; font-weight: bold; font-size: 24px;">🔑</div>
              <h1 style="color: #ffffff; font-size: 22px; font-weight: 800; margin: 18px 0 6px 0; letter-spacing: -0.5px;">Password Reset Code</h1>
              <p style="color: #a1a1aa; font-size: 14px; margin: 0;">Hi ${name || "there"},</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 10px 0 20px 0; color: #d4d4d8; font-size: 14px; line-height: 22px; text-align: center;">
              Use the 6-digit verification code below to reset your password:
            </td>
          </tr>
          <tr>
            <td style="text-align: center; padding: 10px 0 28px 0;">
              <div style="display: inline-block; background-color: #1a1d26; border: 2px dashed #6366f1; border-radius: 14px; padding: 16px 36px;">
                <span style="font-size: 34px; font-weight: 900; letter-spacing: 10px; color: #818cf8; font-family: 'Courier New', Courier, monospace;">
                  ${code}
                </span>
              </div>
            </td>
          </tr>
          <tr>
            <td style="border-top: 1px solid #27272a; padding-top: 20px; color: #71717a; font-size: 12px; line-height: 18px; text-align: center;">
              This code will expire in <strong>15 minutes</strong>.<br>
              If you didn't request a password reset, you can safely ignore this email.
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;

  const text = `Hi ${name || "there"},\n\nYour password reset code is: ${code}\n\nThis code will expire in 15 minutes. If you did not request this, you can safely ignore this email.`;

  const result = await sendEmail({
    to: email,
    subject: `${code} is your password reset code`,
    html,
    text,
  });

  return result.success;
}

/**
 * Sends a password reset link (legacy fallback)
 */
export async function sendPasswordResetEmail(email: string, name: string, token: string): Promise<boolean> {
  const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:3000";
  const resetUrl = `${baseUrl}/reset-password?token=${token}`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <title>Reset your password - GamesSurEarn</title>
      </head>
      <body style="background-color: #09090b; color: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; padding: 40px 20px; margin: 0;">
        <table align="center" border="0" cellpadding="0" cellspacing="0" style="max-width: 560px; width: 100%; background-color: #12141a; border: 1px solid #27272a; border-radius: 16px; overflow: hidden; padding: 32px;">
          <tr>
            <td style="text-align: center; padding-bottom: 24px;">
              <div style="display: inline-block; width: 44px; height: 44px; line-height: 44px; border-radius: 12px; background: linear-gradient(135deg, #f43f5e, #fb923c); color: #ffffff; font-weight: bold; font-size: 22px;">🔒</div>
              <h1 style="color: #ffffff; font-size: 22px; font-weight: 800; margin: 16px 0 6px 0; letter-spacing: -0.5px;">Password Reset Request</h1>
              <p style="color: #a1a1aa; font-size: 14px; margin: 0;">Hi ${name || "there"},</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 12px 0 24px 0; color: #d4d4d8; font-size: 14px; line-height: 24px;">
              We received a request to reset your password for your GamesSurEarn account. Click the button below to choose a new password:
            </td>
          </tr>
          <tr>
            <td style="text-align: center; padding: 12px 0 28px 0;">
              <a href="${resetUrl}" style="background-color: #f43f5e; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 9999px; font-weight: 700; font-size: 14px; display: inline-block; box-shadow: 0 4px 14px rgba(244, 63, 94, 0.35);">
                Reset Password
              </a>
            </td>
          </tr>
          <tr>
            <td style="border-top: 1px solid #27272a; padding-top: 20px; color: #71717a; font-size: 12px; line-height: 18px;">
              If you didn't ask to reset your password, no action is needed. Your account remains completely secure.<br><br>
              Or copy and paste this URL into your browser:<br>
              <a href="${resetUrl}" style="color: #fb7185; word-break: break-all;">${resetUrl}</a>
              <br><br>
              This link is single-use and will expire in <strong>1 hour</strong>.
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;

  const text = `Hi ${name || "there"},\n\nWe received a request to reset your GamesSurEarn password. Visit this link to set a new password:\n${resetUrl}\n\nThis link will expire in 1 hour. If you didn't request this, you can ignore this email.`;

  const result = await sendEmail({
    to: email,
    subject: "Reset your GamesSurEarn password",
    html,
    text,
  });

  return result.success;
}

/**
 * Sends a payout status update email when an admin approves or rejects a redemption.
 */
export async function sendRedemptionStatusEmail(params: {
  email: string;
  name: string;
  status: "APPROVED" | "REJECTED";
  payoutMethod: string;
  rewardDisplay: string;
  coins: number;
  notes?: string | null;
  providerTxId?: string | null;
}): Promise<boolean> {
  const { email, name, status, payoutMethod, rewardDisplay, coins, notes, providerTxId } = params;
  const isApproved = status === "APPROVED";
  const subject = isApproved
    ? `Your ${rewardDisplay} payout has been approved!`
    : `Update on your ${rewardDisplay} payout request`;

  const html = `
    <!DOCTYPE html>
    <html>
      <body style="background-color: #09090b; color: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 32px 20px; margin: 0;">
        <table align="center" border="0" cellpadding="0" cellspacing="0" style="max-width: 540px; width: 100%; background-color: #12141a; border: 1px solid #27272a; border-radius: 16px; padding: 28px;">
          <tr>
            <td>
              <h2 style="color: #ffffff; margin: 0 0 12px 0;">${isApproved ? "✅ Payout Approved" : "❌ Payout Rejected & Refunded"}</h2>
              <p style="color: #d4d4d8; font-size: 14px; line-height: 22px;">
                Hi ${name || "there"},<br><br>
                ${
                  isApproved
                    ? `Your <strong>${payoutMethod}</strong> redemption for <strong>${rewardDisplay}</strong> (${coins.toLocaleString()} Coins) has been fulfilled.`
                    : `Your <strong>${payoutMethod}</strong> redemption for <strong>${rewardDisplay}</strong> was rejected and <strong>${coins.toLocaleString()} Coins</strong> have been refunded to your available balance.`
                }
              </p>
              ${providerTxId ? `<p style="color: #a1a1aa; font-size: 13px;">Reference / TX ID: <code>${providerTxId}</code></p>` : ""}
              ${notes ? `<p style="color: #a1a1aa; font-size: 13px;">Notes: ${notes}</p>` : ""}
              <p style="color: #71717a; font-size: 12px; margin-top: 24px;">— The GamesSurEarn Team</p>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;

  const text = isApproved
    ? `Hi ${name || "there"}, your ${payoutMethod} payout for ${rewardDisplay} (${coins} Coins) has been fulfilled.${providerTxId ? ` Reference: ${providerTxId}` : ""}`
    : `Hi ${name || "there"}, your ${payoutMethod} payout for ${rewardDisplay} was rejected and ${coins} Coins were refunded.${notes ? ` Reason: ${notes}` : ""}`;

  const result = await sendEmail({ to: email, subject, html, text });
  return result.success;
}
