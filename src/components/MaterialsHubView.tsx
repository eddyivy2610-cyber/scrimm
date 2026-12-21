"use client";

import { useMemo, useState } from "react";
import {
  STUDY_MATERIAL_FOLDERS,
  type StudyMaterialFolder,
} from "@/lib/study-materials";

interface MaterialsHubViewProps {
  onBackHome: () => void;
}

export default function MaterialsHubView({
  onBackHome,
}: MaterialsHubViewProps) {
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(
    STUDY_MATERIAL_FOLDERS[0]?.id ?? null,
  );
  const [search, setSearch] = useState("");

  const totalMaterials = useMemo(
    () =>
      STUDY_MATERIAL_FOLDERS.reduce((sum, folder) => sum + folder.items.length, 0),
    [],
  );

  const selectedFolder: StudyMaterialFolder | null = useMemo(
    () =>
      STUDY_MATERIAL_FOLDERS.find((f) => f.id === selectedFolderId) ?? null,
    [selectedFolderId],
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const pool = selectedFolder
      ? selectedFolder.items.map((item) => ({
          ...item,
          folderName: selectedFolder.shortName,
        }))
      : STUDY_MATERIAL_FOLDERS.flatMap((folder) =>
          folder.items.map((item) => ({
            ...item,
            folderName: folder.shortName,
          })),
        );

    if (!q) return pool;
    return pool.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [search, selectedFolder]);

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header Banner */}
      <section className="bg-white border border-gray-200/80 rounded-3xl p-6 sm:p-8 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#eff6ff] border border-[#bfdbfe] text-[#2563eb] text-[11px] font-bold uppercase tracking-wide">
                Study Library
              </span>
              <span className="text-xs font-medium text-gray-500">
                {STUDY_MATERIAL_FOLDERS.length}{" "}
                {STUDY_MATERIAL_FOLDERS.length === 1 ? "folder" : "folders"} ·{" "}
                {totalMaterials} {totalMaterials === 1 ? "PDF" : "PDFs"}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
              Study Materials
            </h1>
            <p className="text-sm text-gray-600 max-w-xl leading-relaxed">
              Browse downloadable PDF study guides, extended summaries, and
              revision notes organised by subject folder.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackHome}
            className="self-start sm:self-center px-4 py-2 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs sm:text-sm font-semibold text-gray-800 cursor-pointer shrink-0"
          >
            ← Back to Home
          </button>
        </div>

        {/* Search input */}
        <div className="mt-5 relative max-w-md">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search summaries, authors, or topics..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50/60 focus:bg-white focus:border-[#2563eb] focus:outline-none text-sm text-gray-900 placeholder:text-gray-400 transition-colors"
          />
        </div>
      </section>

      {/* Subject Folders */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
            Folders
          </h2>
          {selectedFolder && (
            <button
              type="button"
              onClick={() => setSelectedFolderId(null)}
              className="text-xs font-semibold text-[#2563eb] hover:underline cursor-pointer"
            >
              Show all materials
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {STUDY_MATERIAL_FOLDERS.map((folder) => {
            const isActive = selectedFolderId === folder.id;
            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => setSelectedFolderId(folder.id)}
                className={`text-left rounded-2xl border p-5 transition-all cursor-pointer ${
                  isActive
                    ? "bg-[#eff6ff] border-[#2563eb] shadow-xs"
                    : "bg-white border-gray-200/80 hover:border-[#93c5fd] hover:bg-gray-50/50"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                      isActive
                        ? "bg-[#2563eb] text-white"
                        : "bg-[#eff6ff] text-[#2563eb]"
                    }`}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      className="w-5 h-5"
                    >
                      <path
                        d="M3.5 6.5A2 2 0 0 1 5.5 4.5h4.2l1.8 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-11Z"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      isActive
                        ? "bg-white text-[#2563eb]"
                        : "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {folder.items.length}{" "}
                    {folder.items.length === 1 ? "file" : "files"}
                  </span>
                </div>
                <h3 className="mt-3.5 text-base font-bold text-gray-900">
                  {folder.shortName}
                </h3>
                <p className="mt-1 text-xs text-gray-600 line-clamp-2 leading-relaxed">
                  {folder.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Folder Contents */}
      <section className="bg-white border border-gray-200/80 rounded-3xl p-6 sm:p-8 shadow-2xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-gray-100">
          <div className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <span className="text-gray-400">Materials</span>
            <span className="text-gray-300">/</span>
            <span className="text-[#2563eb]">
              {selectedFolder ? selectedFolder.name : "All Folders"}
            </span>
          </div>
          <span className="text-xs font-medium text-gray-500">
            {filteredItems.length}{" "}
            {filteredItems.length === 1 ? "document" : "documents"}
          </span>
        </div>

        {filteredItems.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <p className="text-sm font-semibold text-gray-700">
              No materials match &ldquo;{search}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => setSearch("")}
              className="text-xs font-semibold text-[#2563eb] hover:underline cursor-pointer"
            >
              Clear search
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {filteredItems.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl border border-gray-200/80 bg-gray-50/40 hover:bg-white hover:border-[#bfdbfe] p-5 transition-all flex flex-col md:flex-row md:items-center justify-between gap-5"
              >
                <div className="flex items-start gap-4 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-100 text-red-600 flex flex-col items-center justify-center shrink-0">
                    <span className="text-[10px] font-extrabold tracking-wider">
                      PDF
                    </span>
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-[#2563eb] bg-[#eff6ff] px-2 py-0.5 rounded-md">
                        {item.category}
                      </span>
                      <span className="text-xs text-gray-500 font-medium">
                        {item.pages} pages · {item.fileSize}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-lg font-extrabold text-gray-900 leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-xs font-semibold text-gray-500">
                      {item.subtitle}
                    </p>
                    <p className="text-xs sm:text-sm text-gray-600 leading-relaxed max-w-2xl">
                      {item.description}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {item.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2.5 py-0.5 rounded-full bg-white border border-gray-200 text-[11px] font-semibold text-gray-600"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs sm:text-sm font-semibold text-gray-800 transition-colors"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="w-4 h-4"
                    >
                      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                    Read PDF
                  </a>
                  <a
                    href={item.href}
                    download={item.fileName}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      className="w-4 h-4"
                    >
                      <path
                        d="M12 4v11m0 0-4-4m4 4 4-4M4 19h16"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    Download PDF
                  </a>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
