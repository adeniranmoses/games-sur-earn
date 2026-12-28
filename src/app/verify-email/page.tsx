"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams?.get("token");
  const emailParam = searchParams?.get("email");
  const isUnverifiedRedirect = searchParams?.get("unverified") === "true";

  const initialStatus: "loading" | "success" | "error" | "resend_mode" =
    isUnverifiedRedirect && !token ? "resend_mode" : !token ? "error" : "loading";

  const initialMessage =
    isUnverifiedRedirect && !token
      ? "You need to verify your email before signing in. Enter your email below to receive a new verification link."
      : !token
      ? "No verification token was provided. Please check the link in your email."
      : "";

  const [status, setStatus] = useState<"loading" | "success" | "error" | "resend_mode">(initialStatus);
  const [message, setMessage] = useState(initialMessage);
  const [resendEmail, setResendEmail] = useState(emailParam || "");
  const [resendStatus, setResendStatus] = useState<"idle" | "submitting" | "sent" | "failed">("idle");
  const [resendMsg, setResendMsg] = useState("");
  const [devVerifyUrl, setDevVerifyUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!token || isUnverifiedRedirect) return;

    let ignore = false;
    const verify = async () => {
      try {
        const res = await fetch("/api/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data = await res.json();
        if (ignore) return;

        if (res.ok) {
          setStatus("success");
          setMessage(data.message || "Your email has been verified successfully!");
        } else {
          setStatus("error");
          setMessage(data.message || "This verification link is invalid or has expired.");
        }
      } catch {
        if (!ignore) {
          setStatus("error");
          setMessage("Connection error. Please try again.");
        }
      }
    };

    verify();
    return () => {
      ignore = true;
    };
  }, [token, isUnverifiedRedirect]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resendEmail) return;

    setResendStatus("submitting");
    setDevVerifyUrl(null);
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: resendEmail }),
      });
      const data = await res.json();
      setResendStatus(res.ok ? "sent" : "failed");
      setResendMsg(data.message || "Verification email sent! Check your inbox.");
      if (data.devVerifyUrl) {
        setDevVerifyUrl(data.devVerifyUrl);
      }
    } catch {
      setResendStatus("failed");
      setResendMsg("Failed to send verification email. Please try again.");
    }
  };

  return (
    <div className="w-full max-w-md p-8 rounded-3xl bg-white border border-[#E2E8F0] shadow-sm flex flex-col items-center text-center">
      {status === "loading" && (
        <div className="flex flex-col items-center py-6 gap-4">
          <div className="w-12 h-12 rounded-full border-2 border-[#1769D2]/20 border-t-[#1769D2] animate-spin" />
          <h2 className="text-xl font-bold text-[#102A43] tracking-tight">Verifying your email...</h2>
          <p className="text-xs text-[#64748B]">Securing your account and activating rewards access.</p>
        </div>
      )}

      {status === "success" && (
        <div className="flex flex-col items-center py-4 gap-4 w-full">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-2xl text-emerald-600">
            ✓
          </div>
          <h2 className="text-2xl font-bold text-[#102A43] tracking-tight">Email Verified!</h2>
          <p className="text-sm text-[#64748B] leading-relaxed">{message}</p>
          <div className="w-full pt-4">
            <Link
              href="/login"
              className="w-full inline-block py-3 px-6 rounded-xl bg-[#1769D2] hover:bg-[#1558b0] text-white font-bold text-sm shadow-xs transition-all"
            >
              Sign In to Your Account →
            </Link>
          </div>
        </div>
      )}

      {status === "resend_mode" && (
        <div className="flex flex-col items-center py-4 gap-4 w-full">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-2xl">
            ✉️
          </div>
          <h2 className="text-xl font-bold text-[#102A43] tracking-tight">Verify Your Email</h2>
          <p className="text-xs text-[#64748B] leading-relaxed">{message}</p>

          <div className="w-full p-4 rounded-2xl bg-[#F5F7FA] border border-[#E2E8F0] text-left flex flex-col gap-3">
            <p className="text-xs font-semibold text-[#102A43]">Send a new verification link:</p>
            {resendStatus !== "sent" ? (
              <form onSubmit={handleResend} className="flex flex-col gap-2">
                <input
                  type="email"
                  placeholder="Enter your account email"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                  required
                  className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#E2E8F0] text-[#102A43] text-xs placeholder:text-[#94A3B8] focus:outline-none focus:border-[#1769D2]"
                />
                <button
                  type="submit"
                  disabled={resendStatus === "submitting"}
                  className="w-full py-2.5 rounded-xl bg-[#1769D2] hover:bg-[#1558b0] disabled:opacity-50 text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  {resendStatus === "submitting" ? "Sending..." : "Send Verification Link"}
                </button>
                {resendStatus === "failed" && (
                  <p className="text-rose-600 text-[11px] font-medium">{resendMsg}</p>
                )}
              </form>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-emerald-700 text-xs font-medium">✓ {resendMsg}</p>
                {devVerifyUrl && (
                  <a
                    href={devVerifyUrl}
                    className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#EAF3FF] border border-[#BFDBFE] text-[#1769D2] hover:underline text-xs font-bold transition-colors"
                  >
                    🔗 Click here to verify your email (sandbox)
                  </a>
                )}
              </div>
            )}
          </div>
          <Link href="/login" className="text-xs font-semibold text-[#64748B] hover:text-[#102A43] transition-colors mt-1">
            ← Back to Sign In
          </Link>
        </div>
      )}

      {status === "error" && (
        <div className="flex flex-col items-center py-4 gap-4 w-full">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-2xl text-rose-600">
            ✕
          </div>
          <h2 className="text-xl font-bold text-[#102A43] tracking-tight">Verification Failed</h2>
          <p className="text-xs text-[#64748B] leading-relaxed">{message}</p>

          <div className="w-full mt-2 p-4 rounded-2xl bg-[#F5F7FA] border border-[#E2E8F0] text-left flex flex-col gap-3">
            <p className="text-xs font-semibold text-[#102A43]">Need a fresh verification link?</p>
            {resendStatus !== "sent" ? (
              <form onSubmit={handleResend} className="flex flex-col gap-2">
                <input
                  type="email"
                  placeholder="Enter your account email"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                  required
                  className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#E2E8F0] text-[#102A43] text-xs placeholder:text-[#94A3B8] focus:outline-none focus:border-[#1769D2]"
                />
                <button
                  type="submit"
                  disabled={resendStatus === "submitting"}
                  className="w-full py-2.5 rounded-xl bg-[#1769D2] hover:bg-[#1558b0] disabled:opacity-50 text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  {resendStatus === "submitting" ? "Sending..." : "Resend Verification Email"}
                </button>
                {resendStatus === "failed" && (
                  <p className="text-rose-600 text-[11px] font-medium">{resendMsg}</p>
                )}
              </form>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-[11px] text-emerald-700 font-medium">{resendMsg}</p>
                {devVerifyUrl && (
                  <a
                    href={devVerifyUrl}
                    className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#EAF3FF] border border-[#BFDBFE] text-[#1769D2] hover:underline text-xs font-bold transition-colors"
                  >
                    🔗 Click here to verify your email (sandbox)
                  </a>
                )}
              </div>
            )}
          </div>

          <Link href="/login" className="text-xs font-semibold text-[#64748B] hover:text-[#102A43] transition-colors mt-2">
            Back to Sign In
          </Link>
        </div>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#102A43] flex flex-col items-center justify-center p-6 selection:bg-[#EAF3FF] selection:text-[#1769D2] font-sans">
      <Suspense fallback={<div className="text-[#64748B] text-sm">Loading verification...</div>}>
        <VerifyEmailContent />
      </Suspense>
    </div>
  );
}
