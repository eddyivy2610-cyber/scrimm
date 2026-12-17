"use client";

import React, { useState } from "react";

interface QuestionImageCanvasProps {
  src: string;
  alt: string;
}

export function QuestionImageCanvas({ src, alt }: QuestionImageCanvasProps) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  if (!src) return null;

  return (
    <>
      <div className="inline-flex flex-col items-start gap-1.5 max-w-full">
        <div className="relative group rounded-xl border border-gray-200 bg-white p-2 shadow-2xs max-w-full">
          {!loaded && !failed && (
            <div className="w-56 h-32 rounded-lg bg-gray-100 animate-pulse" />
          )}

          {failed ? (
            <div className="px-4 py-6 rounded-lg bg-gray-50 border border-dashed border-gray-300 text-xs text-gray-500">
              Diagram could not be loaded.
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              className="block cursor-zoom-in focus:outline-none"
              title="Click to enlarge diagram"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={alt}
                loading="eager"
                decoding="async"
                onLoad={() => setLoaded(true)}
                onError={() => {
                  setFailed(true);
                  setLoaded(true);
                }}
                className={`block max-h-36 sm:max-h-44 w-auto max-w-full object-contain rounded-lg bg-white transition-opacity ${
                  loaded ? "opacity-100" : "opacity-0 absolute inset-0"
                }`}
              />
            </button>
          )}

          {!failed && loaded && (
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              aria-label="Enlarge diagram"
              className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity bg-white/95 border border-gray-200 text-gray-700 hover:text-[#2563eb] rounded-lg px-2 py-1 text-[11px] font-semibold shadow-xs cursor-pointer"
            >
              Zoom
            </button>
          )}
        </div>
      </div>

      {zoomOpen && !failed && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setZoomOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-gray-200 shadow-2xl max-w-3xl w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-2">
              <span className="text-xs font-bold text-gray-700">{alt}</span>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                className="text-xs font-semibold text-gray-500 hover:text-gray-900 cursor-pointer"
              >
                Close ✕
              </button>
            </div>
            <div className="flex items-center justify-center bg-white rounded-xl p-2 max-h-[75dvh] overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={alt}
                className="max-w-full max-h-[70dvh] w-auto h-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
