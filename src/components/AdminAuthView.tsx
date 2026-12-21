"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useState, useSyncExternalStore } from "react";
import { ScrimmLogoMark } from "@/components/ScrimmLogoMark";

export function AdminAuthView() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const adminTheme = useSyncExternalStore<"dark" | "light">(
    (onStoreChange) => {
      window.addEventListener("storage", onStoreChange);
      window.addEventListener("scrimm-admin-theme", onStoreChange);
      return () => {
        window.removeEventListener("storage", onStoreChange);
        window.removeEventListener("scrimm-admin-theme", onStoreChange);
      };
    },
    () => {
      try {
        return window.localStorage.getItem("scrimm_admin_theme") === "light"
          ? "light"
          : "dark";
      } catch {
        return "dark";
      }
    },
    () => "dark"
  );

  const isDark = adminTheme === "dark";

  const toggleTheme = () => {
    const next = isDark ? "light" : "dark";
    try {
      window.localStorage.setItem("scrimm_admin_theme", next);
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new Event("scrimm-admin-theme"));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Invalid admin email or password.");
        return;
      }
      router.push("/devmod");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main
      data-admin-theme={adminTheme}
      className={`admin-console font-sans min-h-dvh flex flex-col transition-colors duration-200 ${
        isDark ? "bg-[#090b0f] text-zinc-100" : "bg-[#f8fafc] text-slate-900"
      }`}
    >
      {/* Top Bar with Theme Switch */}
      <div className="w-full px-5 py-4 flex items-center justify-between">
        <Link
          href="/"
          className={`text-xs font-semibold transition-colors ${
            isDark
              ? "text-zinc-400 hover:text-zinc-100"
              : "text-slate-500 hover:text-slate-900"
          }`}
        >
          ← Student App
        </Link>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
            isDark
              ? "bg-[#0f131a] border-white/[0.1] text-zinc-200 hover:bg-white/[0.06]"
              : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
          }`}
        >
          {isDark ? (
            <>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="w-3.5 h-3.5 text-[#60a5fa]"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
              </svg>
              <span>Light</span>
            </>
          ) : (
            <>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="w-3.5 h-3.5 text-[#2563eb]"
                aria-hidden="true"
              >
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
              <span>Dark</span>
            </>
          )}
        </button>
      </div>

      {/* Centered Auth Card */}
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md space-y-6 animate-scale-in">
          <div className="text-center space-y-2">
            <Link
              href="/devmod/login"
              className="inline-flex items-center gap-2.5"
            >
              <ScrimmLogoMark size="lg" />
              <span className="inline-flex items-baseline gap-1">
                <span className="text-3xl font-extrabold tracking-tight">
                  scrimm
                </span>
                <sub className="text-xs font-extrabold text-[#2563eb] uppercase tracking-wider">
                  admin
                </sub>
              </span>
            </Link>
            <p className="text-xs text-zinc-400">
              Authorized administrators only. Scrimm Educational Control Room.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className={`rounded-2xl border p-6 sm:p-7 space-y-4 ${
              isDark
                ? "bg-[#0d1016] border-white/[0.08] shadow-2xl"
                : "bg-white border-slate-200 shadow-sm"
            }`}
          >
            <div>
              <h1 className="text-lg font-bold tracking-tight">
                Administrator Sign In
              </h1>
              <p className="text-xs text-zinc-400 mt-0.5">
                Sign in with your Scrimm Admin credentials to continue.
              </p>
            </div>

            {error && (
              <div
                key={error}
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold animate-shake ${
                  isDark
                    ? "border-red-500/40 bg-red-950/50 text-red-200"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                {error}
              </div>
            )}

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold">Admin Email</span>
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@scrimm.edu"
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-[#2563eb] ${
                  isDark
                    ? "border-white/[0.1] bg-[#090b0f] text-white placeholder:text-zinc-500"
                    : "border-slate-200 bg-white text-slate-900 placeholder:text-slate-400"
                }`}
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Password</span>
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="text-[11px] font-semibold text-[#2563eb] hover:underline cursor-pointer"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              <input
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-[#2563eb] ${
                  isDark
                    ? "border-white/[0.1] bg-[#090b0f] text-white placeholder:text-zinc-500"
                    : "border-slate-200 bg-white text-slate-900 placeholder:text-slate-400"
                }`}
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-sm font-bold transition-colors cursor-pointer admin-keep-white"
            >
              {loading ? "Verifying..." : "Sign in to Control Room"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
