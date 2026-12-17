import React from "react";

interface ScrimmLogoMarkProps {
  size?: "sm" | "md" | "lg";
  variant?: "default" | "white";
}

/**
 * Renders the tightly cropped official Scrimm brand emblem with zero excess whitespace.
 */
export function ScrimmLogoMark({
  size = "md",
  variant = "default",
}: ScrimmLogoMarkProps) {
  const boxClass =
    size === "sm"
      ? "w-7 h-7 rounded-lg"
      : size === "lg"
        ? "w-10 h-10 rounded-xl"
        : "w-8 h-8 rounded-lg";

  return (
    <span
      className={`${boxClass} overflow-hidden inline-flex items-center justify-center shrink-0`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/scrimm-logo.png"
        alt="scrimm logo"
        className={`w-full h-full object-contain ${
          variant === "white" ? "brightness-0 invert" : ""
        }`}
      />
    </span>
  );
}
