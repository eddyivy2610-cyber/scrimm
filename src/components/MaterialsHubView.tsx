"use client";

import { useMemo, useState } from "react";
import { STUDY_MATERIALS } from "@/lib/study-materials";

interface MaterialsHubViewProps {
  onBackHome: () => void;
  onOpenNovel?: () => void;
}

type ViewMode = "grid" | "list";
type SortMode = "newest" | "oldest" | "subject" | "name";

function PdfFileGlyph({ size = "lg" }: { size?: "sm" | "lg" }) {
  const dims = size === "lg" ? "w-10 h-12" : "w-7 h-8";
  return (
    <svg
      viewBox="0 0 40 48"
      fill="none"
      className={`${dims} shrink-0 drop-shadow-[0_2px_4px_rgba(239,68,68,0.18)]`}
      aria-hidden="true"
    >
      <path
        d="M4 6a4 4 0 0 1 4-4h18l10 10v30a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V6Z"
        fill="#ef4444"
      />
      <path d="M26 2v8a2 2 0 0 0 2 2h8L26 2Z" fill="#fca5a5" />
      <text
        x="20"
        y="33"
        textAnchor="middle"
        fill="#ffffff"
        fontSize="10"
        fontWeight="800"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
        letterSpacing="0.5"
      >
        PDF
      </text>
    </svg>
  );
}

export default function MaterialsHubView({
  onBackHome,
  onOpenNovel,
}: MaterialsHubViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [sortMode, setSortMode] = useState<SortMode>("newest");
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  const subjects = useMemo(
    () => Array.from(new Set(STUDY_MATERIALS.map((m) => m.subject))).sort(),
    [],
  );

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = STUDY_MATERIALS.filter((item) => {
      if (subjectFilter !== "all" && item.subject !== subjectFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        String(item.year).includes(q)
      );
    });

    const sorted = [...filtered];
    if (sortMode === "newest") {
      sorted.sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
    } else if (sortMode === "oldest") {
      sorted.sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
    } else if (sortMode === "subject") {
      sorted.sort(
        (a, b) =>
          a.subject.localeCompare(b.subject) ||
          b.year - a.year ||
          a.title.localeCompare(b.title),
      );
    } else if (sortMode === "name") {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    }
    return sorted;
  }, [search, sortMode, subjectFilter]);

  return (
    <div className="space-y-4 animate-fade-up">
      {/* Minimal Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="text-xs font-semibold text-gray-500 hover:text-gray-900 cursor-pointer"
          >
            ← Home
          </button>
          <span className="text-gray-300">|</span>
          <span className="text-xs font-medium text-gray-500">
            {visibleItems.length}{" "}
            {visibleItems.length === 1 ? "result" : "results"}
          </span>
        </div>

        {/* Right Controls: Search + Subject + Sort + Grid/List Toggle */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" strokeLinecap="round" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find material..."
              className="w-36 sm:w-48 pl-8 pr-3 py-1.5 rounded-lg border border-gray-200 bg-white focus:border-[#2563eb] focus:outline-none text-xs text-gray-900 placeholder:text-gray-400"
            />
          </div>

          <select
            aria-label="Filter by subject"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-700 focus:border-[#2563eb] focus:outline-none cursor-pointer"
          >
            <option value="all">All Subjects</option>
            {subjects.map((subject) => (
              <option key={subject} value={subject}>
                {subject}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="w-3.5 h-3.5 text-gray-500"
            >
              <path d="M4 7h16M7 12h10M10 17h4" strokeLinecap="round" />
            </svg>
            <span className="hidden sm:inline text-gray-500">Sort:</span>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="bg-transparent text-xs font-semibold text-gray-900 focus:outline-none cursor-pointer pr-1"
            >
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="subject">Subject (A–Z)</option>
              <option value="name">Name (A–Z)</option>
            </select>
          </label>

          {/* Grid / List Toggle */}
          <div
            className="inline-flex items-center rounded-lg border border-gray-200 bg-white p-0.5"
            role="group"
            aria-label="View mode"
          >
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              title="Grid view"
              aria-pressed={viewMode === "grid"}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === "grid"
                  ? "bg-gray-100 text-gray-900"
                  : "text-gray-400 hover:text-gray-700"
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="w-3.5 h-3.5"
              >
                <rect x="4" y="4" width="6.5" height="6.5" rx="1.2" />
                <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2" />
                <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2" />
                <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              title="List view"
              aria-pressed={viewMode === "list"}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === "list"
                  ? "bg-gray-100 text-gray-900"
                  : "text-gray-400 hover:text-gray-700"
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="w-3.5 h-3.5"
              >
                <path
                  d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {onOpenNovel && (
        <div className="bg-white border border-gray-200/80 rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-[#2563eb] flex items-center justify-center shrink-0">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                className="w-4 h-4"
              >
                <path
                  d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-gray-900 truncate">
                  Prescribed Reading: The Lekki Headmaster
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#eff6ff] border border-[#bfdbfe] text-[#1d4ed8] text-[10px] font-bold shrink-0">
                  2027 Novel
                </span>
              </div>
              <p className="text-xs text-gray-500 truncate">
                Chapter-by-chapter study &amp; interactive CBT practice (240 questions)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenNovel}
            className="px-3.5 py-1.5 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
          >
            Open Reading Hub →
          </button>
        </div>
      )}

      {visibleItems.length === 0 ? (
        <div className="bg-white border border-gray-200/80 rounded-2xl py-12 text-center space-y-2">
          <p className="text-sm font-semibold text-gray-700">
            No materials found
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setSubjectFilter("all");
            }}
            className="text-xs font-semibold text-[#2563eb] hover:underline cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : viewMode === "grid" ? (
        /* Grid View */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleItems.map((item) => (
            <article
              key={item.id}
              className="group bg-white border border-gray-200/80 rounded-2xl overflow-hidden hover:border-gray-300 hover:shadow-sm transition-all flex flex-col"
            >
              <a
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="h-40 bg-[#f7f8fa] group-hover:bg-[#f2f4f7] transition-colors flex items-center justify-center border-b border-gray-100"
                title={`Open ${item.title}`}
              >
                <PdfFileGlyph size="lg" />
              </a>

              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-sm font-semibold text-gray-900 truncate hover:text-[#2563eb] transition-colors"
                    title={item.title}
                  >
                    {item.title}
                  </a>
                  <p className="mt-0.5 text-xs text-gray-400 truncate">
                    {item.subject} · {item.year} · {item.pages}p · {item.fileSize}
                  </p>
                </div>

                <a
                  href={item.href}
                  download={item.fileName}
                  title="Download PDF"
                  aria-label={`Download ${item.title}`}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-[#eff6ff] hover:border-[#bfdbfe] hover:text-[#2563eb] text-xs font-semibold text-gray-700 transition-colors"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    className="w-3.5 h-3.5"
                  >
                    <path
                      d="M12 4v11m0 0-4-4m4 4 4-4M4 19h16"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className="hidden xl:inline">Download</span>
                </a>
              </div>
            </article>
          ))}
        </div>
      ) : (
        /* List View */
        <div className="bg-white border border-gray-200/80 rounded-2xl divide-y divide-gray-100 overflow-hidden">
          {visibleItems.map((item) => (
            <div
              key={item.id}
              className="px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-gray-50/70 transition-colors"
            >
              <a
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3.5 min-w-0 flex-1"
              >
                <PdfFileGlyph size="sm" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900 truncate hover:text-[#2563eb] transition-colors">
                    {item.title}
                  </p>
                  <p className="text-xs text-gray-400 truncate">
                    {item.subject} · {item.year} · {item.pages} pages ·{" "}
                    {item.fileSize}
                  </p>
                </div>
              </a>

              <a
                href={item.href}
                download={item.fileName}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-[#eff6ff] hover:border-[#bfdbfe] hover:text-[#2563eb] text-xs font-semibold text-gray-700 transition-colors"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  className="w-3.5 h-3.5"
                >
                  <path
                    d="M12 4v11m0 0-4-4m4 4 4-4M4 19h16"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                Download
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
