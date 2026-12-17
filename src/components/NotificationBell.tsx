"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useRef, useState } from "react";

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  category: "update" | "exam" | "announcement";
  createdAt: string;
  read: boolean;
  href?: string;
}

interface NotificationBellProps {
  isAuthenticated: boolean;
  onOpen?: () => void;
}

const GUEST_READ_KEY = "scrimm_guest_read_notifications_v1";

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  );
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-NG", {
    month: "short",
    day: "numeric",
  });
}

function loadGuestReadIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(GUEST_READ_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveGuestReadIds(ids: Set<string>): void {
  try {
    window.localStorage.setItem(
      GUEST_READ_KEY,
      JSON.stringify([...ids].slice(-100))
    );
  } catch {
    // ignore storage quota errors
  }
}

export function NotificationBell({
  isAuthenticated,
  onOpen,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        notifications?: NotificationItem[];
      };
      const raw = Array.isArray(data.notifications) ? data.notifications : [];
      if (!isAuthenticated) {
        const guestRead = loadGuestReadIds();
        setItems(
          raw.map((item) => ({
            ...item,
            read: item.read || guestRead.has(item.id),
          }))
        );
      } else {
        setItems(raw);
      }
    } catch {
      // keep existing items on transient network error
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch("/api/notifications", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          notifications?: NotificationItem[];
        };
        if (cancelled) return;
        const raw = Array.isArray(data.notifications) ? data.notifications : [];
        if (!isAuthenticated) {
          const guestRead = loadGuestReadIds();
          setItems(
            raw.map((item) => ({
              ...item,
              read: item.read || guestRead.has(item.id),
            }))
          );
        } else {
          setItems(raw);
        }
      } catch {
        // keep existing items on transient network error
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    const interval = window.setInterval(() => {
      void load();
    }, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const unreadItems = items.filter((n) => !n.read);
  const unreadCount = unreadItems.length;

  const markRead = async (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setItems((prev) =>
      prev.map((item) => (idSet.has(item.id) ? { ...item, read: true } : item))
    );

    if (!isAuthenticated) {
      const guestRead = loadGuestReadIds();
      for (const id of ids) guestRead.add(id);
      saveGuestReadIds(guestRead);
      return;
    }

    try {
      await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          ids.length === 1
            ? { action: "mark_read", notificationId: ids[0] }
            : { action: "mark_all_read", notificationIds: ids }
        ),
      });
    } catch {
      // optimistic UI already updated
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        aria-expanded={open}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) {
            onOpen?.();
            void fetchNotifications();
          }
        }}
        className="pressable relative p-2 rounded-full text-gray-600 hover:bg-gray-100 cursor-pointer"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          className="w-5 h-5"
        >
          <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9Z" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" strokeLinecap="round" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-extrabold flex items-center justify-center ring-2 ring-white tabular-nums">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-12 z-40 w-[330px] sm:w-[370px] bg-white border border-gray-200 rounded-2xl shadow-xl overflow-hidden animate-scale-in">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2 bg-gray-50/60">
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-gray-900">
                Updates &amp; Notifications
              </span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#eff6ff] text-[#1d4ed8] text-[10px] font-extrabold tabular-nums">
                  {unreadCount} new
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markRead(unreadItems.map((n) => n.id))}
                className="text-[11px] font-bold text-[#2563eb] hover:text-[#1d4ed8] cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-[380px] overflow-y-auto divide-y divide-gray-100">
            {loading ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="space-y-1.5">
                    <div className="h-3.5 w-40 rounded skeleton-shimmer" />
                    <div className="h-3 w-full rounded skeleton-shimmer" />
                  </div>
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2">
                <div className="mx-auto w-10 h-10 rounded-full bg-[#eff6ff] text-[#2563eb] flex items-center justify-center">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="w-5 h-5"
                  >
                    <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9Z" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" strokeLinecap="round" />
                  </svg>
                </div>
                <p className="text-xs font-bold text-gray-900">
                  You&apos;re all caught up!
                </p>
                <p className="text-[11px] text-gray-500">
                  New past question drops, ranked exams, and platform updates
                  will appear here.
                </p>
              </div>
            ) : (
              items.map((item) => {
                const isExam = item.category === "exam";
                const content = (
                  <div
                    className={`px-4 py-3.5 transition-colors flex items-start gap-3 ${
                      item.read
                        ? "bg-white hover:bg-gray-50/70"
                        : "bg-[#eff6ff]/45 hover:bg-[#eff6ff]/75"
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        isExam
                          ? "bg-amber-100 text-amber-700"
                          : "bg-[#dbeafe] text-[#1d4ed8]"
                      }`}
                    >
                      {isExam ? (
                        <svg
                          viewBox="0 0 24 24"
                          fill="currentColor"
                          className="w-4 h-4"
                        >
                          <path d="M18 4h-2V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v1H6a2 2 0 0 0-2 2v2a4 4 0 0 0 4 4h.2A5 5 0 0 0 11 14.9V18H8v2h8v-2h-3v-3.1A5 5 0 0 0 15.8 12h.2a4 4 0 0 0 4-4V6a2 2 0 0 0-2-2Z" />
                        </svg>
                      ) : (
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className="w-4 h-4"
                        >
                          <path
                            d="M12 3v3m0 12v3M4.2 7.5l2.6 1.5m10.4 6 2.6 1.5M4.2 16.5l2.6-1.5m10.4-6 2.6-1.5"
                            strokeLinecap="round"
                          />
                        </svg>
                      )}
                    </span>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-extrabold text-gray-900 leading-snug">
                          {item.title}
                        </p>
                        {!item.read && (
                          <span className="mt-1 w-2 h-2 rounded-full bg-[#2563eb] shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-gray-600 leading-relaxed">
                        {item.body}
                      </p>
                      <div className="flex items-center justify-between pt-0.5 text-[10px] font-semibold text-gray-400">
                        <span>{formatRelativeTime(item.createdAt)}</span>
                        {item.href && (
                          <span className="text-[#2563eb]">View →</span>
                        )}
                      </div>
                    </div>
                  </div>
                );

                return item.href ? (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => {
                      if (!item.read) void markRead([item.id]);
                      setOpen(false);
                    }}
                    className="block"
                  >
                    {content}
                  </Link>
                ) : (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (!item.read) void markRead([item.id]);
                    }}
                    className="block w-full text-left cursor-pointer"
                  >
                    {content}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
