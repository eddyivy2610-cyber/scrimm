"use client";

import React, { useEffect, useMemo, useState } from "react";

interface RankedWindowItem {
  id: string;
  sitting: "morning" | "evening";
  opensAt: string;
  latestStartAt: string;
  closesAt: string;
  status: string;
}

interface RankedExamItem {
  id: string;
  title: string;
  category: "subject" | "full_mock";
  subject: string | null;
  durationMinutes: number;
  status: string;
  openAt: string;
  closeAt: string;
  windows: RankedWindowItem[];
  myAttempt: {
    id: string;
    sitting: "morning" | "evening" | null;
    status: string;
  } | null;
}

interface NextRankedExamCountdownProps {
  variant?: "compact" | "banner";
}

function formatLagosTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-NG", {
      timeZone: "Africa/Lagos",
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

function formatCountdown(ms: number): {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
} {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { days, hours, minutes, seconds };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function NextRankedExamCountdown({
  variant = "banner",
}: NextRankedExamCountdownProps) {
  const [exams, setExams] = useState<RankedExamItem[] | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    fetch("/api/exams/ranked", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return;
        const json = (await res.json()) as { exams?: RankedExamItem[] };
        if (!cancelled) {
          setExams(Array.isArray(json.exams) ? json.exams : []);
        }
      })
      .catch(() => {
        if (!cancelled) setExams([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const nextTarget = useMemo(() => {
    if (!exams || exams.length === 0) return null;

    type Candidate = {
      exam: RankedExamItem;
      win: RankedWindowItem;
      state: "open" | "upcoming";
      targetMs: number;
      sortMs: number;
    };

    const candidates: Candidate[] = [];

    for (const exam of exams) {
      if (exam.status !== "scheduled" && exam.status !== "open") continue;
      for (const win of exam.windows) {
        if (win.status === "cancelled" || win.status === "closed") continue;
        const opensMs = new Date(win.opensAt).getTime();
        const latestMs = new Date(win.latestStartAt).getTime();
        const closesMs = new Date(win.closesAt).getTime();

        if (nowMs >= opensMs && nowMs < closesMs) {
          candidates.push({
            exam,
            win,
            state: "open",
            targetMs: nowMs < latestMs ? latestMs : closesMs,
            sortMs: opensMs - 10_000_000_000, // prioritize open windows first
          });
        } else if (opensMs > nowMs) {
          candidates.push({
            exam,
            win,
            state: "upcoming",
            targetMs: opensMs,
            sortMs: opensMs,
          });
        }
      }
    }

    candidates.sort((a, b) => a.sortMs - b.sortMs);
    return candidates[0] ?? null;
  }, [exams, nowMs]);

  if (exams === null) {
    return variant === "compact" ? (
      <div className="rounded-xl bg-white/85 border border-[#bfdbfe]/60 px-3 py-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="h-2.5 w-24 rounded skeleton-shimmer-blue" />
          <div className="h-3 w-14 rounded skeleton-shimmer-blue" />
        </div>
        <div className="h-3 w-36 rounded skeleton-shimmer" />
      </div>
    ) : (
      <div className="rounded-2xl bg-white border border-gray-200/80 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2 flex-1 min-w-[200px]">
          <div className="h-4 w-36 rounded-full skeleton-shimmer-blue" />
          <div className="h-4 w-56 rounded-md skeleton-shimmer" />
          <div className="h-3 w-40 rounded-md skeleton-shimmer" />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="w-12 h-12 rounded-xl skeleton-shimmer-blue" />
          ))}
        </div>
      </div>
    );
  }

  if (!nextTarget) {
    if (variant === "compact") {
      return (
        <div className="rounded-xl bg-white/85 border border-[#bfdbfe]/80 px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#2563eb]">
              Next Ranked Exam
            </div>
            <div className="text-xs text-gray-600 truncate">
              No ranked sitting scheduled yet
            </div>
          </div>
          <span className="text-[11px] font-semibold text-gray-400 shrink-0">
            WAT
          </span>
        </div>
      );
    }

    return (
      <div className="rounded-2xl bg-[#eff6ff] border border-[#bfdbfe]/80 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-[#dbeafe] text-[#2563eb] flex items-center justify-center shrink-0">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="w-4 h-4"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563eb]">
              Next Ranked Exam Countdown
            </div>
            <p className="text-xs sm:text-sm text-gray-700">
              No upcoming ranked examination is scheduled yet. Check back soon for the next Morning/Evening sitting (Africa/Lagos).
            </p>
          </div>
        </div>
      </div>
    );
  }

  const remaining = formatCountdown(nextTarget.targetMs - nowMs);
  const sittingLabel =
    nextTarget.win.sitting === "morning" ? "Morning Sitting" : "Evening Sitting";
  const isOpen = nextTarget.state === "open";
  const countdownText =
    remaining.days > 0
      ? `${remaining.days}d ${pad2(remaining.hours)}h ${pad2(remaining.minutes)}m ${pad2(remaining.seconds)}s`
      : `${pad2(remaining.hours)}:${pad2(remaining.minutes)}:${pad2(remaining.seconds)}`;

  if (variant === "compact") {
    return (
      <div className="rounded-xl bg-white/95 border border-[#bfdbfe] px-3 py-2.5 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#2563eb] flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isOpen ? "bg-emerald-500 animate-pulse" : "bg-[#2563eb]"
              }`}
            />
            {isOpen ? "Ranked Exam Open" : "Next Ranked Exam"}
          </span>
          <span className="text-xs font-extrabold tabular-nums text-[#1d4ed8]">
            {countdownText}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-gray-600">
          <span className="truncate font-semibold text-gray-800">
            {nextTarget.exam.title}
          </span>
          <span className="shrink-0 text-[10px] text-gray-500">
            {sittingLabel}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-gradient-to-r from-[#eff6ff] via-[#dbeafe]/70 to-[#eff6ff] border border-[#bfdbfe] px-5 py-4 flex flex-wrap items-center justify-between gap-4 shadow-2xs">
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
              isOpen
                ? "bg-emerald-100 text-emerald-800"
                : "bg-[#2563eb] text-white"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isOpen ? "bg-emerald-600 animate-pulse" : "bg-white"
              }`}
            />
            {isOpen ? "OPEN NOW" : "NEXT RANKED EXAM"}
          </span>
          <span className="text-xs font-semibold text-[#1d4ed8]">
            {sittingLabel} • {nextTarget.exam.durationMinutes} min
          </span>
        </div>
        <h2 className="text-sm sm:text-base font-extrabold text-gray-900 truncate">
          {nextTarget.exam.title}
        </h2>
        <p className="text-xs text-gray-600">
          {isOpen
            ? `Window closes ${formatLagosTime(nextTarget.win.closesAt)} (WAT)`
            : `Opens ${formatLagosTime(nextTarget.win.opensAt)} (WAT)`}
        </p>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {[
          { label: "Days", value: pad2(remaining.days) },
          { label: "Hrs", value: pad2(remaining.hours) },
          { label: "Min", value: pad2(remaining.minutes) },
          { label: "Sec", value: pad2(remaining.seconds) },
        ].map((unit) => (
          <div
            key={unit.label}
            className="min-w-[48px] rounded-xl bg-white border border-[#bfdbfe] px-2.5 py-1.5 text-center shadow-2xs"
          >
            <div className="text-base sm:text-lg font-extrabold tabular-nums text-[#1d4ed8] leading-tight">
              {unit.value}
            </div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
              {unit.label}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
