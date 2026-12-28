"use client";

import { useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams?.get("token");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setStatus("error");
      setMessage("Reset token is missing from the URL. Please use the link sent to your email.");
      return;
    }

    if (password.length < 8) {
      setStatus("error");
      setMessage("Password must be at least 8 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setStatus("error");
      setMessage("Passwords do not match.");
      return;
    }

    setIsLoading(true);
    setStatus("idle");
    setMessage("");

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const data = await res.json();

      if (res.ok) {
        setStatus("success");
        setMessage(data.message || "Password updated successfully!");
        setTimeout(() => {
          router.push("/login");
        }, 3000);
      } else {
        setStatus("error");
        setMessage(data.message || "Failed to reset password. The link may have expired.");
      }
    } catch {
      setStatus("error");
      setMessage("Network error. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="w-full max-w-md p-8 rounded-3xl bg-white border border-[#E2E8F0] shadow-sm flex flex-col items-center text-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center text-2xl font-black">
          ✕
        </div>
        <h1 className="text-xl font-bold text-[#102A43] tracking-tight">Invalid Reset Link</h1>
        <p className="text-xs text-[#64748B]">
          No password reset token was detected in your link. Please request a new link from the forgot password page.
        </p>
        <Link
          href="/forgot-password"
          className="mt-2 py-2.5 px-6 rounded-xl bg-[#1769D2] hover:bg-[#1558b0] text-white font-bold text-xs transition-colors"
        >
          Request New Link
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md p-8 rounded-3xl bg-white border border-[#E2E8F0] shadow-sm flex flex-col gap-6">
      <div className="flex flex-col items-center text-center gap-2">
        <div className="w-12 h-12 rounded-2xl bg-[#1769D2] flex items-center justify-center text-xl font-bold shadow-xs text-white">
          🔑
        </div>
        <h1 className="text-2xl font-bold text-[#102A43] tracking-tight">Create New Password</h1>
        <p className="text-xs text-[#64748B]">
          Set a strong, new password for your GamesSurEarn account.
        </p>
      </div>

      {status === "success" ? (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-col items-center gap-3 text-center">
          <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-xl">
            ✓
          </div>
          <span className="text-emerald-800 text-sm font-semibold">{message}</span>
          <p className="text-xs text-[#64748B]">Redirecting you to the sign-in page in a few seconds...</p>
          <Link
            href="/login"
            className="mt-2 py-2.5 px-6 rounded-xl bg-[#1769D2] hover:bg-[#1558b0] text-white text-xs font-bold transition-colors"
          >
            Sign In Now →
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {status === "error" && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
              {message}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-[#102A43]">New Password</label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 pr-14 rounded-xl bg-white border border-[#E2E8F0] text-[#102A43] text-sm placeholder:text-[#94A3B8] focus:outline-none focus:border-[#1769D2] focus:ring-1 focus:ring-[#1769D2] transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-3 text-[#64748B] hover:text-[#102A43] text-xs font-semibold cursor-pointer"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-[#102A43]">Confirm New Password</label>
            <input
              type={showPassword ? "text" : "password"}
              required
              minLength={8}
              placeholder="Re-enter new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-white border border-[#E2E8F0] text-[#102A43] text-sm placeholder:text-[#94A3B8] focus:outline-none focus:border-[#1769D2] focus:ring-1 focus:ring-[#1769D2] transition-colors"
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3.5 rounded-xl bg-[#1769D2] hover:bg-[#1558b0] disabled:opacity-50 text-white font-bold text-sm shadow-xs transition-all cursor-pointer"
          >
            {isLoading ? "Updating Password..." : "Update Password"}
          </button>
        </form>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#102A43] flex flex-col items-center justify-center p-6 selection:bg-[#EAF3FF] selection:text-[#1769D2] font-sans">
      <Suspense fallback={<div className="text-[#64748B] text-sm">Loading reset form...</div>}>
        <ResetPasswordContent />
      </Suspense>
    </div>
  );
}
