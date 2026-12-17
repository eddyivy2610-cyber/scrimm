import React from "react";

export function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-[#f5f6f8] flex">
      {/* Sidebar skeleton */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-white border-r border-gray-200/80 p-5 flex-col gap-6">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl skeleton-shimmer" />
          <div className="h-5 w-28 rounded-lg skeleton-shimmer" />
        </div>
        <div className="space-y-2.5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-10 rounded-xl skeleton-shimmer" />
          ))}
        </div>
        <div className="mt-auto h-36 rounded-2xl skeleton-shimmer-blue" />
      </aside>

      {/* Main area skeleton */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-gray-200/80 px-6 flex items-center justify-between gap-4">
          <div className="h-9 w-72 max-w-full rounded-full skeleton-shimmer" />
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full skeleton-shimmer" />
            <div className="w-9 h-9 rounded-full skeleton-shimmer" />
          </div>
        </header>

        <main className="max-w-6xl w-full mx-auto p-5 sm:p-8 space-y-6">
          {/* Hero banner */}
          <div className="h-44 rounded-3xl skeleton-shimmer-blue border border-[#bfdbfe]/60" />

          {/* 4 quick action cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="bg-white rounded-2xl border border-gray-200/80 p-5 space-y-3"
              >
                <div className="w-9 h-9 rounded-xl skeleton-shimmer" />
                <div className="h-4 w-28 rounded-md skeleton-shimmer" />
                <div className="h-3 w-36 rounded-md skeleton-shimmer" />
              </div>
            ))}
          </div>

          {/* Bottom 2-column section */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-200/80 p-5 space-y-3">
              <div className="h-5 w-36 rounded-md skeleton-shimmer" />
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 rounded-xl skeleton-shimmer" />
              ))}
            </div>
            <div className="bg-white rounded-2xl border border-gray-200/80 p-5 space-y-3">
              <div className="h-5 w-28 rounded-md skeleton-shimmer" />
              <div className="h-14 rounded-xl skeleton-shimmer-blue" />
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-9 rounded-lg skeleton-shimmer" />
              ))}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

export function LeaderboardTableSkeleton() {
  return (
    <div className="space-y-4 animate-fade-up" aria-busy="true" aria-label="Loading leaderboard">
      {/* Standing card skeleton */}
      <div className="rounded-2xl bg-white border border-gray-200/80 px-5 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-full skeleton-shimmer-blue shrink-0" />
          <div className="space-y-2">
            <div className="h-4 w-40 rounded-md skeleton-shimmer" />
            <div className="h-3 w-56 rounded-md skeleton-shimmer" />
          </div>
        </div>
        <div className="h-9 w-28 rounded-full skeleton-shimmer-blue shrink-0" />
      </div>

      {/* Table skeleton */}
      <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs">
        <div className="border-b border-gray-100 bg-gray-50/70 px-6 py-3 flex items-center justify-between gap-4">
          <div className="h-3 w-12 rounded skeleton-shimmer" />
          <div className="h-3 w-24 rounded skeleton-shimmer" />
          <div className="h-3 w-16 rounded skeleton-shimmer hidden sm:block" />
          <div className="h-3 w-14 rounded skeleton-shimmer hidden sm:block" />
          <div className="h-3 w-14 rounded skeleton-shimmer" />
        </div>
        <div className="divide-y divide-gray-100">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-4 min-w-0 flex-1">
                <div className="w-8 h-6 rounded-full skeleton-shimmer shrink-0" />
                <div className="w-8 h-8 rounded-full skeleton-shimmer-blue shrink-0" />
                <div className="h-4 w-36 max-w-[45%] rounded-md skeleton-shimmer" />
              </div>
              <div className="hidden sm:block h-3.5 w-16 rounded-md skeleton-shimmer" />
              <div className="hidden sm:block h-3.5 w-10 rounded-md skeleton-shimmer" />
              <div className="h-5 w-16 rounded-full skeleton-shimmer-blue shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function LeaderboardPageSkeleton() {
  return (
    <div className="min-h-screen bg-[#f5f6f8]">
      <header className="bg-white border-b border-gray-200/80 px-4 sm:px-8 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl skeleton-shimmer" />
            <div className="h-5 w-24 rounded-lg skeleton-shimmer" />
          </div>
          <div className="h-4 w-28 rounded-md skeleton-shimmer" />
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 sm:px-8 py-8 space-y-6">
        <div className="h-36 rounded-3xl skeleton-shimmer-blue border border-[#bfdbfe]/60" />
        <div className="h-20 rounded-2xl skeleton-shimmer-blue border border-[#bfdbfe]/50" />
        <div className="h-14 rounded-2xl bg-white border border-gray-200/80 p-3 flex items-center justify-between">
          <div className="h-8 w-44 rounded-full skeleton-shimmer" />
          <div className="h-8 w-36 rounded-full skeleton-shimmer" />
        </div>
        <LeaderboardTableSkeleton />
      </main>
    </div>
  );
}

export function AuthPageSkeleton() {
  return (
    <div className="relative min-h-screen flex flex-col overflow-x-hidden">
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
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 animate-pulse" />
            <div className="h-5 w-24 rounded-lg bg-white/20 animate-pulse" />
          </div>
          <div className="h-7 w-32 rounded-full bg-white/20 animate-pulse" />
        </div>
      </header>
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-lg bg-white/80 backdrop-blur-xl border border-white/55 rounded-3xl shadow-2xl p-6 sm:p-8 space-y-5">
          <div className="h-10 rounded-full skeleton-shimmer" />
          <div className="space-y-2">
            <div className="h-6 w-44 rounded-lg skeleton-shimmer" />
            <div className="h-3.5 w-64 rounded-md skeleton-shimmer" />
          </div>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="h-3 w-16 rounded skeleton-shimmer" />
              <div className="h-10 rounded-xl skeleton-shimmer" />
            </div>
            <div className="space-y-1.5">
              <div className="h-3 w-20 rounded skeleton-shimmer" />
              <div className="h-10 rounded-xl skeleton-shimmer" />
            </div>
          </div>
          <div className="h-11 rounded-full skeleton-shimmer-blue" />
        </div>
      </main>
    </div>
  );
}
