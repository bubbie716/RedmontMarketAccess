import crypto from "node:crypto";
import { prisma } from "@/server/db";

type Bucket = { count: number; resetAt: number };

const localBuckets = new Map<string, Bucket>();
const BUCKET_CLEANUP_INTERVAL_MS = 5 * 60_000;
let lastBucketCleanupAt = 0;

export function resetRateLimitBuckets(): void {
  localBuckets.clear();
}

export type RateLimitConfig = {
  key: string;
  limit: number;
  windowMs: number;
};

export type RateLimitResult = {
  allowed: boolean;
  retryAfterMs: number;
};

function checkLocalRateLimit(config: RateLimitConfig, now: number): RateLimitResult {
  const existing = localBuckets.get(config.key);

  if (!existing || existing.resetAt <= now) {
    localBuckets.set(config.key, { count: 1, resetAt: now + config.windowMs });
    return { allowed: true, retryAfterMs: 0 };
  }

  if (existing.count >= config.limit) {
    return { allowed: false, retryAfterMs: Math.max(0, existing.resetAt - now) };
  }

  existing.count += 1;
  return { allowed: true, retryAfterMs: 0 };
}

async function checkSharedRateLimit(
  config: RateLimitConfig,
  now: number,
): Promise<RateLimitResult> {
  const windowStartMs = Math.floor(now / config.windowMs) * config.windowMs;
  const expiresAt = new Date(windowStartMs + config.windowMs);
  const bucketKey = crypto
    .createHash("sha256")
    .update(JSON.stringify([config.key, config.limit, config.windowMs, windowStartMs]))
    .digest("hex");

  const rows = await prisma.$queryRaw<Array<{ hitCount: number }>>`
    INSERT INTO "public"."RateLimitBucket" AS bucket
      ("bucketKey", "hitCount", "expiresAt")
    VALUES (${bucketKey}, 1, ${expiresAt})
    ON CONFLICT ("bucketKey") DO UPDATE
    SET
      "hitCount" = LEAST(bucket."hitCount" + 1, ${config.limit + 1}),
      "expiresAt" = EXCLUDED."expiresAt"
    RETURNING "hitCount"
  `;

  const hitCount = Number(rows[0]?.hitCount);
  if (!Number.isSafeInteger(hitCount) || hitCount < 1) {
    throw new Error("Shared rate-limit storage returned an invalid counter.");
  }

  if (now - lastBucketCleanupAt >= BUCKET_CLEANUP_INTERVAL_MS) {
    lastBucketCleanupAt = now;
    try {
      await prisma.$executeRaw`
        DELETE FROM "public"."RateLimitBucket"
        WHERE "expiresAt" < ${new Date(now)}
      `;
    } catch {
      // Cleanup is best-effort; the active bucket write above remains authoritative.
      lastBucketCleanupAt = 0;
    }
  }

  return {
    allowed: hitCount <= config.limit,
    retryAfterMs: hitCount <= config.limit ? 0 : Math.max(0, expiresAt.getTime() - now),
  };
}

export async function checkRateLimit(config: RateLimitConfig): Promise<RateLimitResult> {
  if (!Number.isInteger(config.limit) || config.limit < 1 || !Number.isFinite(config.windowMs) || config.windowMs < 1) {
    throw new Error("Rate-limit configuration is invalid.");
  }

  const now = Date.now();
  if (process.env.NODE_ENV !== "production") {
    return checkLocalRateLimit(config, now);
  }

  try {
    return await checkSharedRateLimit(config, now);
  } catch {
    console.error("[rate limit] Shared request protection is unavailable.");
    throw new Error("RATE_LIMIT_UNAVAILABLE");
  }
}

export function rateLimitResponse(retryAfterMs: number): Response {
  const retryAfterSec = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return Response.json(
    { ok: false, message: "Too many requests. Please try again shortly." },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSec),
        "Cache-Control": "no-store",
      },
    },
  );
}

function rateLimitUnavailableResponse(): Response {
  return Response.json(
    { ok: false, message: "Request protection is temporarily unavailable. Please try again shortly." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}

export function clientRateLimitKey(request: Request, label: string): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || request.headers.get("x-real-ip") || "unknown";
  return `${label}:${ip}`;
}

export async function enforceRateLimit(
  request: Request,
  label: string,
  limit: number,
  windowMs: number,
): Promise<Response | null> {
  let result: RateLimitResult;
  try {
    result = await checkRateLimit({
      key: clientRateLimitKey(request, label),
      limit,
      windowMs,
    });
  } catch {
    return rateLimitUnavailableResponse();
  }

  return result.allowed ? null : rateLimitResponse(result.retryAfterMs);
}

export async function assertUserRateLimit(
  userId: string,
  label: string,
  limit: number,
  windowMs: number,
): Promise<void> {
  const result = await checkRateLimit({
    key: `${label}:user:${userId}`,
    limit,
    windowMs,
  });

  if (!result.allowed) {
    throw new Error("RATE_LIMITED");
  }
}
