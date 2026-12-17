import React from "react";

interface ScrimmLogoMarkProps {
  size?: "sm" | "md" | "lg";
}

/**
 * Renders the official `/Scrimm.svg` brand emblem, zoomed cleanly to its centered mark.
 */
export function ScrimmLogoMark({ size = "md" }: ScrimmLogoMarkProps) {
  const boxClass =
    size === "sm"
      ? "w-7 h-7 rounded-lg"
      : size === "lg"
        ? "w-10 h-10 rounded-xl"
        : "w-8 h-8 rounded-lg";

  return (
    <span
      className={`${boxClass} overflow-hidden inline-flex items-center justify-center bg-white shadow-xs shrink-0`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/Scrimm.svg"
        alt="scrimm logo"
        className="w-full h-full object-cover scale-[2.3]"
      />
    </span>
  );
}
