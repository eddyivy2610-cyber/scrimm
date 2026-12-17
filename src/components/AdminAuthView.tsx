"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useState } from "react";

export function AdminAuthView() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      router.push("/admin");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-dvh bg-[#fafafa] text-neutral-950 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-1.5">
          <Link href="/admin/login" className="inline-flex items-baseline gap-0.5">
            <span className="text-3xl font-extrabold tracking-tight text-black">
              scrimm
            </span>
            <sub className="text-sm font-extrabold text-neutral-500 ml-0.5 uppercase tracking-wider">
              admin
            </sub>
          </Link>
          <p className="text-xs text-neutral-500">
            Authorized administrators only. Verified against the Scrimm Admin directory.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-white border border-neutral-200 rounded-2xl p-6 sm:p-7 space-y-4 shadow-xs"
        >
          <div>
            <h1 className="text-lg font-extrabold text-black">
              Administrator Sign In
            </h1>
            <p className="text-xs text-neutral-500 mt-0.5">
              Sign in with your Scrimm Admin credentials to access the control room.
            </p>
          </div>

          {error && (
            <div className="rounded-xl border-2 border-black bg-neutral-50 px-3.5 py-2.5 text-xs font-semibold text-black">
              {error}
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-neutral-800">
              Admin Email
            </span>
            <input
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@scrimm.edu"
              className="w-full rounded-xl border border-neutral-300 focus:border-black px-3.5 py-2.5 text-sm text-black outline-none transition-colors"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-800">
                Password
              </span>
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="text-[11px] font-semibold text-neutral-500 hover:text-black cursor-pointer"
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
              className="w-full rounded-xl border border-neutral-300 focus:border-black px-3.5 py-2.5 text-sm text-black outline-none transition-colors"
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-black hover:bg-neutral-800 disabled:opacity-50 text-white text-sm font-bold transition-colors cursor-pointer"
          >
            {loading ? "Verifying..." : "Sign in to Control Room"}
          </button>
        </form>

        <div className="text-center">
          <Link
            href="/"
            className="text-xs font-semibold text-neutral-500 hover:text-black"
          >
            ← Return to Scrimm Edu Student App
          </Link>
        </div>
      </div>
    </main>
  );
}
