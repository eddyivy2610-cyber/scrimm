import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { RateLimit } from "@/models/RateLimit";

export interface RateLimitConfig {
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: number;
}

interface MemoryBucket {
  count: number;
  resetAt: number;
}

declare global {
  var __scrimmRateLimitStore: Map<string, MemoryBucket> | undefined;
}

const memoryStore: Map<string, MemoryBucket> =
  globalThis.__scrimmRateLimitStore ?? new Map<string, MemoryBucket>();
globalThis.__scrimmRateLimitStore = memoryStore;

function isDbConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim());
}

/**
 * Extracts the best-effort client IP from standard proxy/Vercel headers.
 */
export function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp =
    request.headers.get("x-real-ip") ??
    request.headers.get("cf-connecting-ip") ??
    "unknown";
  return realIp.trim() || "unknown";
}

/**
 * Atomic fixed-window rate limiter. Uses MongoDB (`RateLimit` collection with TTL)
 * when `MONGODB_URI` is configured, and an in-process store in local dev/tests.
 */
export async function checkRateLimit(
  key: string,
  config: RateLimitConfig
): Promise<RateLimitResult> {
  const now = Date.now();
  const nextReset = now + config.windowMs;

  if (isDbConfigured()) {
    await connectDB();
    const nowDate = new Date(now);
    const nextResetDate = new Date(nextReset);

    // Atomically reset expired bucket or increment active bucket
    const doc = await RateLimit.findOneAndUpdate(
      { key },
      [
        {
          $set: {
            count: {
              $cond: [
                {
                  $or: [
                    { $eq: [{ $ifNull: ["$resetAt", null] }, null] },
                    { $lte: ["$resetAt", nowDate] },
                  ],
                },
                1,
                { $add: [{ $ifNull: ["$count", 0] }, 1] },
              ],
            },
            resetAt: {
              $cond: [
                {
                  $or: [
                    { $eq: [{ $ifNull: ["$resetAt", null] }, null] },
                    { $lte: ["$resetAt", nowDate] },
                  ],
                },
                nextResetDate,
                "$resetAt",
              ],
            },
          },
        },
      ],
      { upsert: true, returnDocument: "after", updatePipeline: true }
    ).lean();

    const count = doc?.count ?? 1;
    const resetAtMs = doc?.resetAt ? new Date(doc.resetAt).getTime() : nextReset;
    const allowed = count <= config.limit;
    const retryAfterSeconds = allowed
      ? 0
      : Math.max(1, Math.ceil((resetAtMs - now) / 1000));

    return {
      allowed,
      remaining: Math.max(0, config.limit - count),
      retryAfterSeconds,
      resetAt: resetAtMs,
    };
  }

  // Dev / test in-memory fallback
  const existing = memoryStore.get(key);
  if (!existing || existing.resetAt <= now) {
    memoryStore.set(key, { count: 1, resetAt: nextReset });
    return {
      allowed: true,
      remaining: Math.max(0, config.limit - 1),
      retryAfterSeconds: 0,
      resetAt: nextReset,
    };
  }

  existing.count += 1;
  const allowed = existing.count <= config.limit;
  const retryAfterSeconds = allowed
    ? 0
    : Math.max(1, Math.ceil((existing.resetAt - now) / 1000));

  return {
    allowed,
    remaining: Math.max(0, config.limit - existing.count),
    retryAfterSeconds,
    resetAt: existing.resetAt,
  };
}

export function resetMemoryRateLimits(): void {
  memoryStore.clear();
}

export function rateLimitResponse(
  retryAfterSeconds: number,
  message = "Too many requests. Please try again shortly."
): NextResponse {
  return NextResponse.json(
    { error: message, retryAfterSeconds },
    {
      status: 429,
      headers: {
        "Retry-After": String(Math.max(1, retryAfterSeconds)),
        "Cache-Control": "no-store",
      },
    }
  );
}
