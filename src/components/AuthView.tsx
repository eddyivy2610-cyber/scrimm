"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import React, { useEffect, useState } from "react";
import { ProfileForm } from "@/components/ProfileForm";
import { ScrimmLogoMark } from "@/components/ScrimmLogoMark";
import type { PublicUser } from "@/lib/user-store";

type AuthScreen =
  | "login_choice"
  | "signup_choice"
  | "login_email"
  | "signup_email"
  | "forgot"
  | "reset"
  | "profile";

interface AuthViewProps {
  availableSubjects: string[];
  initialTab?: "login" | "signup";
}

const SCRIMM_HIGHLIGHTS = [
  {
    quote:
      "Scrimm is built to make learning fun by introducing competitive tracking of learners' activity across programming, general examinations, and more.",
    badge: "SC",
    title: "The Scrimm Platform",
    meta: "Competitive Learning · Activity Tracking",
  },
  {
    quote:
      "Scrimm Educational is our dedicated CBT sub-app — realistic computer-based test simulations with real timers, instant practice feedback, and structured review.",
    badge: "ED",
    title: "Scrimm Educational",
    meta: "CBT Simulation · Timed Mocks",
  },
  {
    quote:
      "Compete in weekly ranked exams, track your growth on Official and Personal Best leaderboards, and unlock step-by-step AI explanations after every test.",
    badge: "RK",
    title: "Ranked Exams & AI Review",
    meta: "Leaderboards · Step-by-Step Explanations",
  },
];

function GoogleIcon() {
  return (
    <span className="w-5 h-5 rounded-sm bg-white flex items-center justify-center shrink-0">
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.45a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.56-5.15 3.56-8.87Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3.01c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.1A12 12 0 0 0 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.27 14.27a7.2 7.2 0 0 1 0-4.54v-3.1H1.27a12 12 0 0 0 0 10.74l4-3.1Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0 7.31 0 3.25 2.69 1.27 6.63l4 3.1C6.22 6.88 8.87 4.77 12 4.77Z"
        />
      </svg>
    </span>
  );
}

function MailIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className="w-4 h-4 text-gray-500 shrink-0"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m4 7 8 6 8-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  google_not_configured:
    "Google sign-in is not configured on this server yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your environment variables, or continue with email below.",
  google_cancelled:
    "Google sign-in was cancelled. You can try again or continue with email.",
  google_state: "Your Google sign-in session expired. Please try again.",
  google_unverified_email:
    "Your Google account email must be verified before signing in.",
  google_invalid_email:
    "This Google account email domain is not eligible. Please use a standard verifiable email.",
  google_rate_limited:
    "Too many Google sign-in attempts. Please wait a few minutes and try again.",
  account_suspended:
    "Your account has been suspended. Please contact support for assistance.",
  google_failed:
    "Could not complete Google sign-in. Please try again or use email.",
};

export function AuthView({
  availableSubjects,
  initialTab = "login",
}: AuthViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialErrorCode = searchParams.get("error");
  const initialError = initialErrorCode
    ? (GOOGLE_ERROR_MESSAGES[initialErrorCode] ?? null)
    : null;
  const [screen, setScreen] = useState<AuthScreen>(
    initialTab === "signup" ? "signup_choice" : "login_choice"
  );
  const [createdUser, setCreatedUser] = useState<PublicUser | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);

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
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % SCRIMM_HIGHLIGHTS.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, []);

  const goTo = (next: AuthScreen) => {
    setError(null);
    setInfo(null);
    setScreen(next);
  };

  const handleGoogleContinue = () => {
    setError(null);
    setInfo(null);
    setGoogleLoading(true);
    const params = new URLSearchParams(window.location.search);
    const nextParam = params.get("next");
    const target =
      nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")
        ? `/api/auth/google?next=${encodeURIComponent(nextParam)}`
        : "/api/auth/google";
    window.location.assign(target);
  };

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
        nextParam &&
        nextParam.startsWith("/") &&
        !nextParam.startsWith("//") &&
        nextParam !== "/admin" &&
        !nextParam.startsWith("/admin/")
          ? nextParam
          : data.user.role === "admin"
            ? "/devmod"
            : "/";
      router.replace(safeNext);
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
      setScreen("login_email");
    } catch {
      setError("Network error while resetting password.");
    } finally {
      setLoading(false);
    }
  };

  const activeHighlight = SCRIMM_HIGHLIGHTS[slideIdx];

  return (
    <div className="min-h-screen bg-white text-gray-900 grid grid-cols-1 lg:grid-cols-2">
      {/* Left Brand Showcase Panel */}
      <aside className="relative hidden lg:flex flex-col justify-between p-10 xl:p-14 bg-gradient-to-br from-[#1d4ed8] via-[#1e40af] to-[#172554] text-white overflow-hidden">
        {/* Subtle grid pattern overlay */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.22) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />
        {/* Soft CBT photo texture blended subtly into the blue panel */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-10 mix-blend-luminosity"
          style={{ backgroundImage: "url('/auth-cbt-bg.jpg')" }}
        />

        {/* Top Brand */}
        <div className="relative z-10">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <ScrimmLogoMark size="md" variant="white" />
            <span className="text-xl font-extrabold tracking-tight text-white leading-none">
              scrimm
              <sub className="text-[#93c5fd] text-xs font-extrabold ml-0.5">
                edu
              </sub>
            </span>
          </Link>
        </div>

        {/* Middle Headline */}
        <div className="relative z-10 max-w-md space-y-4 my-auto py-10">
          <h2 className="text-4xl xl:text-[42px] font-extrabold leading-[1.12] tracking-tight">
            Make learning fun. Compete, simulate, and level up.
          </h2>
          <p className="text-sm xl:text-base text-blue-100/90 font-medium leading-relaxed">
            Scrimm Educational · Competitive Activity Tracking · CBT Simulation ·
            Weekly Ranked Exams · AI Explanations.
          </p>
        </div>

        {/* Bottom Scrimm Highlights Carousel Card */}
        <div className="relative z-10 max-w-md rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-6 space-y-5">
          <p
            key={slideIdx}
            className="text-sm leading-relaxed text-blue-50/95 animate-fade-up"
          >
            {activeHighlight.quote}
          </p>

          <div
            key={`author-${slideIdx}`}
            className="flex items-center gap-3 animate-fade-up"
          >
            <div className="w-9 h-9 rounded-lg bg-white/15 border border-white/20 flex items-center justify-center text-xs font-extrabold text-white shrink-0">
              {activeHighlight.badge}
            </div>
            <div>
              <div className="text-xs font-bold text-white">
                {activeHighlight.title}
              </div>
              <div className="text-[11px] text-blue-200/85">
                {activeHighlight.meta}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 pt-1">
            {SCRIMM_HIGHLIGHTS.map((item, idx) => (
              <button
                key={item.title}
                type="button"
                aria-label={`View highlight ${idx + 1}`}
                onClick={() => setSlideIdx(idx)}
                className={`h-1 rounded-full transition-all duration-300 cursor-pointer ${
                  idx === slideIdx
                    ? "w-6 bg-white"
                    : "w-2 bg-white/35 hover:bg-white/60"
                }`}
              />
            ))}
          </div>
        </div>
      </aside>

      {/* Right Clean Auth Column */}
      <div className="flex flex-col min-h-screen bg-white">
        {/* Top bar */}
        <header className="px-6 sm:px-10 py-5 flex items-center justify-between">
          <Link href="/" className="flex lg:hidden items-center gap-2">
            <ScrimmLogoMark size="md" />
            <span className="text-lg font-extrabold tracking-tight text-gray-900 leading-none">
              scrimm
              <sub className="text-[#2563eb] text-xs font-extrabold ml-0.5">
                edu
              </sub>
            </span>
          </Link>
          <div className="hidden lg:block" />
          <Link
            href="/"
            className="text-xs font-semibold text-gray-500 hover:text-[#2563eb] transition-colors"
          >
            ← Back to Dashboard
          </Link>
        </header>

        {/* Centered Auth Content */}
        <main className="flex-1 flex items-center justify-center px-6 sm:px-10 py-6">
          <div className="w-full max-w-[380px] space-y-5">
            {screen === "profile" && createdUser ? (
              <div key="profile" className="animate-fade-up">
                <ProfileForm
                  user={createdUser}
                  availableSubjects={availableSubjects}
                  title={`Welcome, ${createdUser.displayName}!`}
                  subtitle="Optional profile setup — add your UTME combination now or skip and set it before your first mock."
                  submitLabel="Save & Go to Dashboard"
                  onSaved={() => {
                    router.replace("/");
                    router.refresh();
                  }}
                  onSkip={() => {
                    router.replace("/");
                    router.refresh();
                  }}
                />
              </div>
            ) : (
              <>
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

                {/* Choice Screen: Login */}
                {screen === "login_choice" && (
                  <div key="login_choice" className="space-y-5 animate-fade-up">
                    <div>
                      <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight">
                        Welcome back
                      </h1>
                      <p className="text-xs sm:text-sm text-gray-500 mt-1">
                        Log in to pick up where you stopped.
                      </p>
                    </div>

                    <div className="space-y-3.5">
                      <button
                        type="button"
                        disabled={googleLoading}
                        onClick={handleGoogleContinue}
                        className="pressable w-full h-11 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-60 text-white text-sm font-bold shadow-xs flex items-center justify-center gap-2.5 cursor-pointer"
                      >
                        {googleLoading ? (
                          <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                        ) : (
                          <GoogleIcon />
                        )}
                        {googleLoading
                          ? "Redirecting to Google..."
                          : "Continue with Google"}
                      </button>

                      <div className="relative flex items-center py-1">
                        <div className="flex-1 border-t border-gray-200" />
                        <span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                          OR
                        </span>
                        <div className="flex-1 border-t border-gray-200" />
                      </div>

                      <button
                        type="button"
                        onClick={() => goTo("login_email")}
                        className="pressable w-full h-11 rounded-lg bg-white hover:bg-gray-50 border border-gray-200 text-gray-800 text-sm font-semibold flex items-center justify-center gap-2.5 cursor-pointer"
                      >
                        <MailIcon />
                        Log in with email
                      </button>
                    </div>

                    <p className="text-center text-xs text-gray-500 pt-1">
                      New to Scrimm Educational?{" "}
                      <button
                        type="button"
                        onClick={() => goTo("signup_choice")}
                        className="font-bold text-[#2563eb] hover:text-[#1d4ed8] cursor-pointer"
                      >
                        Create an account
                      </button>
                    </p>
                  </div>
                )}

                {/* Choice Screen: Sign Up */}
                {screen === "signup_choice" && (
                  <div key="signup_choice" className="space-y-5 animate-fade-up">
                    <div>
                      <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight">
                        Create your account
                      </h1>
                      <p className="text-xs sm:text-sm text-gray-500 mt-1">
                        Start practising UTME past questions and ranked mocks.
                      </p>
                    </div>

                    <div className="space-y-3.5">
                      <button
                        type="button"
                        disabled={googleLoading}
                        onClick={handleGoogleContinue}
                        className="pressable w-full h-11 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-60 text-white text-sm font-bold shadow-xs flex items-center justify-center gap-2.5 cursor-pointer"
                      >
                        {googleLoading ? (
                          <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                        ) : (
                          <GoogleIcon />
                        )}
                        {googleLoading
                          ? "Redirecting to Google..."
                          : "Continue with Google"}
                      </button>

                      <div className="relative flex items-center py-1">
                        <div className="flex-1 border-t border-gray-200" />
                        <span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                          OR
                        </span>
                        <div className="flex-1 border-t border-gray-200" />
                      </div>

                      <button
                        type="button"
                        onClick={() => goTo("signup_email")}
                        className="pressable w-full h-11 rounded-lg bg-white hover:bg-gray-50 border border-gray-200 text-gray-800 text-sm font-semibold flex items-center justify-center gap-2.5 cursor-pointer"
                      >
                        <MailIcon />
                        Sign up with email
                      </button>
                    </div>

                    <p className="text-center text-xs text-gray-500 pt-1">
                      Already have an account?{" "}
                      <button
                        type="button"
                        onClick={() => goTo("login_choice")}
                        className="font-bold text-[#2563eb] hover:text-[#1d4ed8] cursor-pointer"
                      >
                        Log in
                      </button>
                    </p>
                  </div>
                )}

                {/* Email Login Form */}
                {screen === "login_email" && (
                  <form
                    key="login_email"
                    onSubmit={handleLogin}
                    className="space-y-4 animate-fade-up"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => goTo("login_choice")}
                        className="text-xs font-semibold text-gray-500 hover:text-gray-900 mb-3 inline-flex items-center gap-1 cursor-pointer"
                      >
                        ← All login options
                      </button>
                      <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight">
                        Log in with email
                      </h1>
                      <p className="text-xs text-gray-500 mt-1">
                        Enter your email and password to continue.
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
                        className="w-full rounded-lg border border-gray-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10 transition-all duration-200"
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
                            setForgotEmail(loginEmail);
                            goTo("forgot");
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
                          className="w-full rounded-lg border border-gray-200 bg-white px-3.5 py-2.5 pr-16 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10 transition-all duration-200"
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
                      className="pressable w-full h-11 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-sm font-bold shadow-xs cursor-pointer flex items-center justify-center gap-2"
                    >
                      {loading && (
                        <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                      )}
                      {loading ? "Signing in..." : "Log in"}
                    </button>

                    <p className="text-center text-xs text-gray-500 pt-1">
                      New to Scrimm Educational?{" "}
                      <button
                        type="button"
                        onClick={() => goTo("signup_email")}
                        className="font-bold text-[#2563eb] hover:text-[#1d4ed8] cursor-pointer"
                      >
                        Create an account
                      </button>
                    </p>
                  </form>
                )}

                {/* Email Sign Up Form */}
                {screen === "signup_email" && (
                  <form
                    key="signup_email"
                    onSubmit={handleSignup}
                    className="space-y-3.5 animate-fade-up"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => goTo("signup_choice")}
                        className="text-xs font-semibold text-gray-500 hover:text-gray-900 mb-3 inline-flex items-center gap-1 cursor-pointer"
                      >
                        ← All sign up options
                      </button>
                      <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight">
                        Sign up with email
                      </h1>
                      <p className="text-xs text-gray-500 mt-1">
                        All fields below are required to get started.
                      </p>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-gray-700">
                        Full name
                      </span>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Chidinma Okafor"
                        className="w-full rounded-lg border border-gray-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10 transition-all duration-200"
                      />
                      <span className="block text-[11px] text-gray-400">
                        Letters, spaces, hyphens, and apostrophes only.
                      </span>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-gray-700">
                        Email
                      </span>
                      <input
                        type="email"
                        required
                        value={signupEmail}
                        onChange={(e) => setSignupEmail(e.target.value)}
                        placeholder="you@gmail.com"
                        className="w-full rounded-lg border border-gray-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10 transition-all duration-200"
                      />
                      <span className="block text-[11px] text-gray-400">
                        Use a real, verifiable email (disposable emails are blocked).
                      </span>
                    </label>

                    <label className="block space-y-1">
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
                          className="w-full rounded-lg border border-gray-200 bg-white px-3.5 py-2.5 pr-16 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10 transition-all duration-200"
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

                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-gray-700">
                        Display name for the leaderboard
                      </span>
                      <input
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="e.g. Chidinma O."
                        className="w-full rounded-lg border border-gray-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10 transition-all duration-200"
                      />
                      <span className="block text-[11px] text-gray-400">
                        2–30 chars (letters, numbers, spaces, dots, hyphens, underscores). Reserved names blocked.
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
                        I consent to the{" "}
                        <Link
                          href="/terms"
                          target="_blank"
                          className="font-semibold text-[#2563eb] hover:underline"
                        >
                          Terms of Service
                        </Link>{" "}
                        and{" "}
                        <Link
                          href="/privacy"
                          target="_blank"
                          className="font-semibold text-[#2563eb] hover:underline"
                        >
                          Privacy Policy
                        </Link>
                        .
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={loading}
                      className="pressable w-full h-11 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-sm font-bold shadow-xs cursor-pointer flex items-center justify-center gap-2"
                    >
                      {loading && (
                        <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                      )}
                      {loading ? "Creating account..." : "Create Account"}
                    </button>

                    <p className="text-center text-xs text-gray-500 pt-1">
                      Already have an account?{" "}
                      <button
                        type="button"
                        onClick={() => goTo("login_email")}
                        className="font-bold text-[#2563eb] hover:text-[#1d4ed8] cursor-pointer"
                      >
                        Log in
                      </button>
                    </p>
                  </form>
                )}

                {/* Forgot Password */}
                {screen === "forgot" && (
                  <form
                    key="forgot"
                    onSubmit={handleForgotPassword}
                    className="space-y-4 animate-fade-up"
                  >
                    <div>
                      <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight">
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
                        placeholder="you@gmail.com"
                        className="w-full rounded-lg border border-gray-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10 transition-all duration-200"
                      />
                    </label>

                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => goTo("login_email")}
                        className="text-xs font-semibold text-gray-600 hover:text-gray-900 cursor-pointer"
                      >
                        ← Back to Login
                      </button>
                      <button
                        type="submit"
                        disabled={loading}
                        className="pressable px-5 h-10 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
                      >
                        {loading ? "Sending..." : "Send Reset Link"}
                      </button>
                    </div>
                  </form>
                )}

                {/* Reset Password */}
                {screen === "reset" && (
                  <form
                    key="reset"
                    onSubmit={handleResetPassword}
                    className="space-y-4 animate-fade-up"
                  >
                    <div>
                      <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight">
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
                        className="w-full rounded-lg border border-gray-200 bg-white px-3.5 py-2.5 text-xs font-mono outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10 transition-all duration-200"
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
                        className="w-full rounded-lg border border-gray-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10 transition-all duration-200"
                      />
                    </label>

                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => goTo("login_email")}
                        className="text-xs font-semibold text-gray-600 hover:text-gray-900 cursor-pointer"
                      >
                        ← Back to Login
                      </button>
                      <button
                        type="submit"
                        disabled={loading}
                        className="pressable px-5 h-10 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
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

        {/* Bottom Legal Footer */}
        <footer className="px-6 py-5 text-center text-[11px] text-gray-400">
          By continuing, you agree to our{" "}
          <Link
            href="/terms"
            className="underline underline-offset-2 text-gray-500 hover:text-[#2563eb] transition-colors"
          >
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link
            href="/privacy"
            className="underline underline-offset-2 text-gray-500 hover:text-[#2563eb] transition-colors"
          >
            Privacy Policy
          </Link>
          .
        </footer>
      </div>
    </div>
  );
}
