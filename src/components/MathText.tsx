"use client";

import katex from "katex";
import React from "react";

interface MathTextProps {
  text: string;
  className?: string;
}

const MATH_TOKEN_REGEX =
  /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$)/g;
const INLINE_FORMAT_REGEX = /(<u>[^<\n]+?<\/u>|\*\*[^*\n]+?\*\*|\*[^*\n]+?\*)/gi;

/**
 * Safely renders inline English/prose emphasis (`*italics*`, `**bold**`, and
 * `<u>underlined</u>` for JAMB Oral English & Lexis target words) as React nodes.
 */
function renderInlineProse(segment: string, keyPrefix: string): React.ReactNode {
  const tokens = segment.split(INLINE_FORMAT_REGEX);
  return tokens.map((tok, i) => {
    const key = `${keyPrefix}-${i}`;
    if (!tok) return null;

    if (
      tok.length > 7 &&
      tok.slice(0, 3).toLowerCase() === "<u>" &&
      tok.slice(-4).toLowerCase() === "</u>"
    ) {
      return (
        <span
          key={key}
          className="underline decoration-2 underline-offset-2 font-semibold"
        >
          {tok.slice(3, -4)}
        </span>
      );
    }

    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return (
        <strong key={key} className="font-bold">
          {tok.slice(2, -2)}
        </strong>
      );
    }

    if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
      return (
        <em key={key} className="italic font-medium">
          {tok.slice(1, -1)}
        </em>
      );
    }

    return <React.Fragment key={key}>{tok}</React.Fragment>;
  });
}

/**
 * Renders prose with safe inline formatting (`*italic*`, `**bold**`, `<u>underline</u>`)
 * interleaved with inline (`$...$`) and display (`$$...$$`) KaTeX math.
 */
export function MathText({ text, className = "" }: MathTextProps) {
  if (!text) return null;

  const parts = text.split(MATH_TOKEN_REGEX);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (
          (part.startsWith("$$") && part.endsWith("$$") && part.length > 4) ||
          (part.startsWith("\\[") && part.endsWith("\\]") && part.length > 4)
        ) {
          const expr = part.slice(2, -2);
          const html = katex.renderToString(expr, {
            displayMode: true,
            throwOnError: false,
          });
          return (
            <span
              key={idx}
              className="my-2 block overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        if (
          (part.startsWith("$") && part.endsWith("$") && part.length > 2) ||
          (part.startsWith("\\(") && part.endsWith("\\)") && part.length > 4)
        ) {
          const expr = part.startsWith("\\(")
            ? part.slice(2, -2)
            : part.slice(1, -1);
          const html = katex.renderToString(expr, {
            displayMode: false,
            throwOnError: false,
          });
          return (
            <span
              key={idx}
              className="inline-block align-middle"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        return (
          <React.Fragment key={idx}>
            {renderInlineProse(part, `p-${idx}`)}
          </React.Fragment>
        );
      })}
    </span>
  );
}
