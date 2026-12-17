"use client";

import React, { useState } from "react";

interface CalculatorModalProps {
  open: boolean;
  onClose: () => void;
}

const KEYS = [
  "C",
  "DEL",
  "(",
  ")",
  "7",
  "8",
  "9",
  "/",
  "4",
  "5",
  "6",
  "*",
  "1",
  "2",
  "3",
  "-",
  "0",
  ".",
  "=",
  "+",
];

function evaluateExpression(expr: string): string {
  const cleaned = expr.replace(/[^0-9+\-*/().%\s]/g, "");
  if (!cleaned.trim()) return "0";

  // Safe recursive-descent arithmetic evaluator (no eval / Function)
  let pos = 0;
  const skipSpaces = () => {
    while (pos < cleaned.length && cleaned[pos] === " ") pos++;
  };

  const parseExpr = (): number => {
    let left = parseTerm();
    while (true) {
      skipSpaces();
      const ch = cleaned[pos];
      if (ch === "+" || ch === "-") {
        pos++;
        const right = parseTerm();
        left = ch === "+" ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseFactor();
    while (true) {
      skipSpaces();
      const ch = cleaned[pos];
      if (ch === "*" || ch === "/") {
        pos++;
        const right = parseFactor();
        if (ch === "/" && right === 0) throw new Error("Division by zero");
        left = ch === "*" ? left * right : left / right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseFactor = (): number => {
    skipSpaces();
    const ch = cleaned[pos];
    if (ch === "+") {
      pos++;
      return parseFactor();
    }
    if (ch === "-") {
      pos++;
      return -parseFactor();
    }
    if (ch === "(") {
      pos++;
      const val = parseExpr();
      skipSpaces();
      if (cleaned[pos] === ")") pos++;
      return val;
    }
    const start = pos;
    while (
      pos < cleaned.length &&
      ((cleaned[pos] >= "0" && cleaned[pos] <= "9") || cleaned[pos] === ".")
    ) {
      pos++;
    }
    if (start === pos) throw new Error("Invalid input");
    const num = Number(cleaned.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error("Invalid number");
    return num;
  };

  const result = parseExpr();
  if (!Number.isFinite(result)) return "Error";
  return Number(result.toPrecision(10)).toString();
}

export function CalculatorModal({ open, onClose }: CalculatorModalProps) {
  const [display, setDisplay] = useState("0");

  if (!open) return null;

  const handleKey = (key: string) => {
    if (key === "C") {
      setDisplay("0");
      return;
    }
    if (key === "DEL") {
      setDisplay((prev) => (prev.length <= 1 ? "0" : prev.slice(0, -1)));
      return;
    }
    if (key === "=") {
      try {
        setDisplay(evaluateExpression(display));
      } catch {
        setDisplay("Error");
      }
      return;
    }
    setDisplay((prev) => {
      if (prev === "0" || prev === "Error") {
        return key === "." ? "0." : key;
      }
      return prev + key;
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className="w-full max-w-xs bg-white rounded-2xl border border-gray-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-[#eff6ff]">
          <span className="text-xs font-bold text-[#1d4ed8]">
            CBT Calculator
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-semibold text-gray-500 hover:text-gray-900 cursor-pointer"
          >
            Close ✕
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-3 text-right font-mono text-lg font-bold text-gray-900 overflow-x-auto">
            {display}
          </div>

          <div className="grid grid-cols-4 gap-2">
            {KEYS.map((key) => {
              const isEquals = key === "=";
              const isOp = ["/", "*", "-", "+", "(", ")"].includes(key);
              const isClear = key === "C" || key === "DEL";
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleKey(key)}
                  className={`h-10 rounded-xl text-sm font-bold cursor-pointer transition-colors ${
                    isEquals
                      ? "bg-[#2563eb] hover:bg-[#1d4ed8] text-white"
                      : isClear
                        ? "bg-red-50 hover:bg-red-100 text-red-700"
                        : isOp
                          ? "bg-[#eff6ff] hover:bg-[#dbeafe] text-[#1d4ed8]"
                          : "bg-gray-100 hover:bg-gray-200 text-gray-900"
                  }`}
                >
                  {key}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
