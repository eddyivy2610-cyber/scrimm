"use client";

import React from "react";

export function LeaderboardHeroIllustration({
  className = "w-36 h-28",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 220 150"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Soft radial glow */}
      <ellipse cx="110" cy="128" rx="84" ry="12" fill="#BFDBFE" fillOpacity="0.65" />
      <circle cx="110" cy="64" r="46" fill="#DBEAFE" fillOpacity="0.65" />

      {/* Sparkles */}
      <path
        d="M36 44L38.5 50.5L45 53L38.5 55.5L36 62L33.5 55.5L27 53L33.5 50.5L36 44Z"
        fill="#3B82F6"
      />
      <path
        d="M184 34L186 39L191 41L186 43L184 48L182 43L177 41L182 39L184 34Z"
        fill="#F59E0B"
      />
      <circle cx="56" cy="28" r="3" fill="#93C5FD" />
      <circle cx="166" cy="68" r="3.5" fill="#60A5FA" />

      {/* 3-step Podium */}
      {/* 2nd place (left) */}
      <rect x="34" y="88" width="48" height="40" rx="8" fill="#DBEAFE" stroke="#93C5FD" strokeWidth="1.5" />
      <text x="58" y="113" textAnchor="middle" fill="#1D4ED8" fontSize="14" fontWeight="800">
        2
      </text>

      {/* 3rd place (right) */}
      <rect x="138" y="98" width="48" height="30" rx="8" fill="#EFF6FF" stroke="#BFDBFE" strokeWidth="1.5" />
      <text x="162" y="118" textAnchor="middle" fill="#3B82F6" fontSize="13" fontWeight="800">
        3
      </text>

      {/* 1st place (center) */}
      <rect x="82" y="74" width="56" height="54" rx="10" fill="#2563EB" />
      <rect x="86" y="78" width="48" height="6" rx="3" fill="#60A5FA" fillOpacity="0.45" />
      <text x="110" y="110" textAnchor="middle" fill="#FFFFFF" fontSize="18" fontWeight="800">
        1
      </text>

      {/* Floating Trophy above #1 */}
      <g className="animate-float">
        {/* Cup handles */}
        <path
          d="M90 30H82C82 42 87 48 95 48"
          stroke="#F59E0B"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M130 30H138C138 42 133 48 125 48"
          stroke="#F59E0B"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        {/* Cup body */}
        <path
          d="M90 22H130V38C130 49.0457 121.046 58 110 58C98.9543 58 90 49.0457 90 38V22Z"
          fill="#FBBF24"
          stroke="#D97706"
          strokeWidth="1.8"
        />
        {/* Cup shine */}
        <path
          d="M98 28V38C98 43 101 47 105 49"
          stroke="#FEF3C7"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        {/* Star inside cup */}
        <path
          d="M110 31L112.1 35.4L117 36L113.4 39.3L114.3 44L110 41.7L105.7 44L106.6 39.3L103 36L107.9 35.4L110 31Z"
          fill="#FFFFFF"
        />
        {/* Stem & base */}
        <rect x="106.5" y="58" width="7" height="8" rx="2" fill="#D97706" />
        <rect x="98" y="65" width="24" height="5" rx="2.5" fill="#F59E0B" />
      </g>
    </svg>
  );
}

export function LeaderboardEmptyIllustration({
  className = "w-52 h-40 mx-auto",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 260 180"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Background cloud / halo */}
      <circle cx="130" cy="90" r="68" fill="#EFF6FF" />
      <circle cx="130" cy="90" r="48" fill="#DBEAFE" fillOpacity="0.6" />
      <ellipse cx="130" cy="154" rx="92" ry="10" fill="#E2E8F0" fillOpacity="0.7" />

      {/* Dashed awaiting podium */}
      <rect
        x="48"
        y="114"
        width="50"
        height="38"
        rx="10"
        fill="#FFFFFF"
        stroke="#93C5FD"
        strokeWidth="2"
        strokeDasharray="5 4"
      />
      <text x="73" y="138" textAnchor="middle" fill="#60A5FA" fontSize="14" fontWeight="800">
        2
      </text>

      <rect
        x="162"
        y="122"
        width="50"
        height="30"
        rx="10"
        fill="#FFFFFF"
        stroke="#BFDBFE"
        strokeWidth="2"
        strokeDasharray="5 4"
      />
      <text x="187" y="142" textAnchor="middle" fill="#93C5FD" fontSize="13" fontWeight="800">
        3
      </text>

      <rect
        x="100"
        y="96"
        width="60"
        height="56"
        rx="12"
        fill="#FFFFFF"
        stroke="#2563EB"
        strokeWidth="2.2"
      />
      <rect x="108" y="103" width="44" height="5" rx="2.5" fill="#DBEAFE" />
      <text x="130" y="134" textAnchor="middle" fill="#2563EB" fontSize="20" fontWeight="800">
        1
      </text>

      {/* Floating Crown & Star */}
      <g className="animate-float">
        <path
          d="M106 72L111 50L123 61L130 45L137 61L149 50L154 72H106Z"
          fill="#FBBF24"
          stroke="#D97706"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <rect x="106" y="72" width="48" height="7" rx="3.5" fill="#F59E0B" />
        <circle cx="111" cy="48" r="3" fill="#FDE68A" stroke="#D97706" strokeWidth="1.5" />
        <circle cx="130" cy="43" r="3.5" fill="#FDE68A" stroke="#D97706" strokeWidth="1.5" />
        <circle cx="149" cy="48" r="3" fill="#FDE68A" stroke="#D97706" strokeWidth="1.5" />
      </g>

      {/* Accent stars */}
      <path
        d="M52 60L54 65L59 67L54 69L52 74L50 69L45 67L50 65L52 60Z"
        fill="#3B82F6"
      />
      <path
        d="M210 68L212 72.5L216.5 74.5L212 76.5L210 81L208 76.5L203.5 74.5L208 72.5L210 68Z"
        fill="#F59E0B"
      />
      <circle cx="80" cy="42" r="3.5" fill="#93C5FD" />
      <circle cx="186" cy="46" r="3" fill="#60A5FA" />
    </svg>
  );
}

export function RankMedalBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span
        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-xs font-extrabold tabular-nums"
        title="1st Place"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5 text-amber-500">
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.955a1 1 0 0 0 .95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.368 2.447a1 1 0 0 0-.364 1.118l1.287 3.955c.3.921-.755 1.688-1.54 1.118l-3.368-2.447a1 1 0 0 0-1.175 0l-3.368 2.447c-.784.57-1.838-.197-1.539-1.118l1.287-3.955a1 1 0 0 0-.364-1.118L2.075 9.382c-.783-.57-.38-1.81.588-1.81h4.162a1 1 0 0 0 .95-.69l1.274-3.955Z" />
        </svg>
        #1
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span
        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-xs font-extrabold tabular-nums"
        title="2nd Place"
      >
        <span className="w-2 h-2 rounded-full bg-slate-400" />
        #2
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span
        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200 text-xs font-extrabold tabular-nums"
        title="3rd Place"
      >
        <span className="w-2 h-2 rounded-full bg-orange-400" />
        #3
      </span>
    );
  }
  return (
    <span className="font-bold text-gray-600 tabular-nums pl-1">#{rank}</span>
  );
}
