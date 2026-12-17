"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useState } from "react";
import { ProfileForm } from "@/components/ProfileForm";
import { ScrimmLogoMark } from "@/components/ScrimmLogoMark";
import type { PublicUser } from "@/lib/user-store";

type AuthScreen = "login" | "signup" | "forgot" | "reset" | "profile";

interface AuthViewProps {
  availableSubjects: string[];
  initialTab?: "login" | "signup";
}

export function AuthView({
  availableSubjects,
  initialTab = "login",
}: AuthViewProps) {
  const router = useRouter();
  const [screen, setScreen] = useState<AuthScreen>(initialTab);
  const [createdUser, setCreatedUser] = useState<PublicUser | null>(null);

  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Sign up state
  const [fullName, setFullName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [consent, setConsent] = useState(false);

  // Forgot / Reset password state
  const [forgotEmail, setForgotEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: loginEmail,
          password: loginPassword,
        }),
      });
      const data = (await res.json()) as { user?: PublicUser; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error ?? "Invalid email or password.");
        return;
      }
      const params = new URLSearchParams(window.location.search);
      const nextParam = params.get("next");
      const safeNext =
        nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")
          ? nextParam
          : data.user.role === "admin"
            ? "/admin"
            : "/";
      router.push(safeNext);
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (signupPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (!consent) {
      setError("Please consent to the Terms and Privacy Policy.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          email: signupEmail,
          password: signupPassword,
          displayName,
          consent,
        }),
      });
      const data = (await res.json()) as { user?: PublicUser; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error ?? "Could not create account.");
        return;
      }
      setCreatedUser(data.user);
      setScreen("profile");
    } catch {
      setError("Network error while creating account.");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: forgotEmail }),
      });
      const data = (await res.json()) as {
        message?: string;
        previewResetToken?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Could not send reset request.");
        return;
      }
      setInfo(
        data.message ??
          "If an account exists for that email, reset instructions have been sent."
      );
      if (data.previewResetToken) {
        setResetToken(data.previewResetToken);
        setScreen("reset");
      }
    } catch {
      setError("Network error while requesting password reset.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: resetToken, password: newPassword }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Reset failed.");
        return;
      }
      setInfo("Password updated. You can now sign in.");
      setScreen("login");
    } catch {
      setError("Network error while resetting password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen text-gray-900 flex flex-col overflow-x-hidden">
      {/* Full-bleed Nigerian CBT Exam Hall Background + Atmospheric Overlay */}
      <div
        aria-hidden="true"
        className="fixed inset-0 -z-20 bg-cover bg-center bg-no-repeat scale-[1.02]"
        style={{ backgroundImage: "url('/auth-cbt-bg.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 -z-10 bg-gradient-to-br from-[#0f172a]/70 via-[#1e3a8a]/50 to-[#0f172a]/75 backdrop-blur-[2px]"
      />

      <header className="bg-white/15 backdrop-blur-md border-b border-white/20 px-4 sm:px-8 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <ScrimmLogoMark size="md" />
            <span className="text-xl font-extrabold tracking-tight text-white leading-none drop-shadow-xs">
              scrimm
              <sub className="text-[#93c5fd] text-xs font-extrabold ml-0.5">
                edu
              </sub>
            </span>
          </Link>

          <Link
            href="/"
            className="pressable px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-semibold text-white backdrop-blur-sm"
          >
            ← Back to Dashboard
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-lg bg-white/80 backdrop-blur-xl border border-white/55 ring-1 ring-white/40 rounded-3xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.5)] p-6 sm:p-8 space-y-6 animate-scale-in">
          {screen === "profile" && createdUser ? (
            <div key="profile" className="animate-fade-up">
              <ProfileForm
                user={createdUser}
                availableSubjects={availableSubjects}
                title={`Welcome, ${createdUser.displayName}!`}
                subtitle="Optional profile setup — add your UTME combination now or skip and set it before your first mock."
                submitLabel="Save & Go to Dashboard"
                onSaved={() => {
                  router.push("/");
                  router.refresh();
                }}
                onSkip={() => {
                  router.push("/");
                  router.refresh();
                }}
              />
            </div>
          ) : (
            <>
              {(screen === "login" || screen === "signup") && (
                <div className="relative grid grid-cols-2 rounded-full bg-slate-900/10 backdrop-blur-sm border border-white/40 p-1">
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[#2563eb] shadow-2xs transition-transform duration-300 ease-out ${
                      screen === "signup" ? "translate-x-full" : "translate-x-0"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setInfo(null);
                      setScreen("login");
                    }}
                    className={`relative z-10 py-2 rounded-full text-xs sm:text-sm font-bold transition-colors duration-200 cursor-pointer ${
                      screen === "login"
                        ? "text-white"
                        : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setInfo(null);
                      setScreen("signup");
                    }}
                    className={`relative z-10 py-2 rounded-full text-xs sm:text-sm font-bold transition-colors duration-200 cursor-pointer ${
                      screen === "signup"
                        ? "text-white"
                        : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    Sign Up
                  </button>
                </div>
              )}

              {error && (
                <div
                  key={error}
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 animate-shake"
                >
                  {error}
                </div>
              )}

              {info && (
                <div className="rounded-xl border border-[#bfdbfe] bg-[#eff6ff] px-3.5 py-2.5 text-xs font-medium text-[#1d4ed8] animate-fade-up">
                  {info}
                </div>
              )}

              {screen === "login" && (
                <form key="login" onSubmit={handleLogin} className="space-y-4 animate-fade-up">
                  <div>
                    <h1 className="text-xl font-extrabold text-gray-900">
                      Sign in to scrimm edu
                    </h1>
                    <p className="text-xs text-gray-500 mt-1">
                      Continue your UTME practice and track your scores.
                    </p>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold text-gray-700">
                      Email
                    </span>
                    <input
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="you@gmail.com"
                      className="w-full rounded-xl border border-white/70 bg-white/75 focus:bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/15 transition-all duration-200"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-700">
                        Password
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setInfo(null);
                          setForgotEmail(loginEmail);
                          setScreen("forgot");
                        }}
                        className="text-xs font-semibold text-[#2563eb] hover:text-[#1d4ed8] cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full rounded-xl border border-white/70 bg-white/75 focus:bg-white px-3.5 py-2.5 pr-16 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/15 transition-all duration-200"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-gray-500 hover:text-gray-800 cursor-pointer"
                      >
                        {showPassword ? "Hide" : "Show"}
                      </button>
                    </div>
                  </label>

                  <button
                    type="submit"
                    disabled={loading}
                    className="pressable w-full py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-sm font-bold shadow-xs cursor-pointer flex items-center justify-center gap-2"
                  >
                    {loading && (
                      <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                    )}
                    {loading ? "Signing in..." : "Login"}
                  </button>
                </form>
              )}

              {screen === "signup" && (
                <form key="signup" onSubmit={handleSignup} className="space-y-4 animate-fade-up">
                  <div>
                    <h1 className="text-xl font-extrabold text-gray-900">
                      Create your account
                    </h1>
                    <p className="text-xs text-gray-500 mt-1">
                      All fields below are required to get started.
                    </p>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold text-gray-700">
                      Full name
                    </span>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Chidinma Okafor"
                      className="w-full rounded-xl border border-white/70 bg-white/75 focus:bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/15 transition-all duration-200"
                    />
                    <span className="block text-[11px] text-gray-400">
                      Letters, spaces, hyphens, and apostrophes only.
                    </span>
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold text-gray-700">
                      Email
                    </span>
                    <input
                      type="email"
                      required
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      placeholder="you@gmail.com"
                      className="w-full rounded-xl border border-white/70 bg-white/75 focus:bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/15 transition-all duration-200"
                    />
                    <span className="block text-[11px] text-gray-400">
                      Use a real, verifiable email address (disposable emails are blocked).
                    </span>
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold text-gray-700">
                      Password (at least 8 characters)
                    </span>
                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={8}
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="w-full rounded-xl border border-white/70 bg-white/75 focus:bg-white px-3.5 py-2.5 pr-16 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/15 transition-all duration-200"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-gray-500 hover:text-gray-800 cursor-pointer"
                      >
                        {showPassword ? "Hide" : "Show"}
                      </button>
                    </div>
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold text-gray-700">
                      Display name for the leaderboard
                    </span>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Chidinma O."
                      className="w-full rounded-xl border border-white/70 bg-white/75 focus:bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/15 transition-all duration-200"
                    />
                    <span className="block text-[11px] text-gray-400">
                      2–30 characters (letters, numbers, spaces, dots, hyphens, underscores). Reserved names are not allowed.
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      required
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#2563eb] rounded cursor-pointer"
                    />
                    <span className="text-xs text-gray-600 leading-relaxed">
                      I consent to the Terms of Service and Privacy Policy.
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={loading}
                    className="pressable w-full py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-sm font-bold shadow-xs cursor-pointer flex items-center justify-center gap-2"
                  >
                    {loading && (
                      <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                    )}
                    {loading ? "Creating account..." : "Create Account"}
                  </button>
                </form>
              )}

              {screen === "forgot" && (
                <form key="forgot" onSubmit={handleForgotPassword} className="space-y-4 animate-fade-up">
                  <div>
                    <h1 className="text-xl font-extrabold text-gray-900">
                      Reset your password
                    </h1>
                    <p className="text-xs text-gray-500 mt-1">
                      Enter your account email to request a password reset.
                    </p>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold text-gray-700">
                      Email
                    </span>
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-white/70 bg-white/75 focus:bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/15 transition-all duration-200"
                    />
                  </label>

                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setScreen("login")}
                      className="text-xs font-semibold text-gray-600 hover:text-gray-900 cursor-pointer"
                    >
                      ← Back to Login
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="px-6 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
                    >
                      {loading ? "Sending..." : "Send Reset Link"}
                    </button>
                  </div>
                </form>
              )}

              {screen === "reset" && (
                <form key="reset" onSubmit={handleResetPassword} className="space-y-4 animate-fade-up">
                  <div>
                    <h1 className="text-xl font-extrabold text-gray-900">
                      Choose a new password
                    </h1>
                    <p className="text-xs text-gray-500 mt-1">
                      Enter your reset code and a new password (8+ characters).
                    </p>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold text-gray-700">
                      Reset token
                    </span>
                    <input
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      className="w-full rounded-xl border border-white/70 bg-white/75 focus:bg-white px-3.5 py-2.5 text-xs font-mono outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/15 transition-all duration-200"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold text-gray-700">
                      New password (at least 8 characters)
                    </span>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full rounded-xl border border-white/70 bg-white/75 focus:bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/15 transition-all duration-200"
                    />
                  </label>

                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setScreen("login")}
                      className="text-xs font-semibold text-gray-600 hover:text-gray-900 cursor-pointer"
                    >
                      ← Back to Login
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="px-6 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
                    >
                      {loading ? "Updating..." : "Update Password"}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
