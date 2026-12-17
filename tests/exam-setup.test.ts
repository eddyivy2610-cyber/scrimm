import { describe, expect, it } from "vitest";
import {
  isLowTimeRemaining,
  LOW_TIME_THRESHOLD_SECONDS,
} from "@/components/Phase1Preview";

describe("Timer low-time red alert", () => {
  it("stays normal above the threshold and switches to red at or below 5 minutes", () => {
    expect(LOW_TIME_THRESHOLD_SECONDS).toBe(300);
    expect(isLowTimeRemaining(301)).toBe(false);
    expect(isLowTimeRemaining(300)).toBe(true);
    expect(isLowTimeRemaining(45)).toBe(true);
    expect(isLowTimeRemaining(0)).toBe(true);
  });
});
