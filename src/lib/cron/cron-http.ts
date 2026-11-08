import crypto from "node:crypto";

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isStrongCronSecret(secret: string): boolean {
  if (!/^[a-f\d]{64}$/i.test(secret)) return false;

  const normalized = secret.toLowerCase();
  // Reject obvious repeated placeholders as well as values with the wrong shape.
  for (let period = 1; period <= 32; period += 1) {
    if (64 % period === 0 && normalized === normalized.slice(0, period).repeat(64 / period)) {
      return false;
    }
  }

  return true;
}

export function validateCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim() || process.env.ROBINHOOD_CRON_SECRET?.trim();
  if (!secret || !isStrongCronSecret(secret)) return false;
  const authHeader = request.headers.get("authorization")?.trim();
  const bearerMatch = authHeader?.match(/^Bearer\s+(.+)$/i);
  if (bearerMatch && secretsMatch(bearerMatch[1].trim(), secret)) return true;
  if (authHeader && secretsMatch(authHeader, secret)) return true;
  if (isProduction()) return false;
  const url = new URL(request.url);
  const querySecret = url.searchParams.get("secret")?.trim();
  return querySecret ? secretsMatch(querySecret, secret) : false;
}

export function cronResponse(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store, no-cache, must-revalidate", Pragma: "no-cache" },
  });
}

export async function runCronSubJob<T>(
  label: string,
  fn: () => Promise<T>,
): Promise<T | { error: string }> {
  try {
    return await fn();
  } catch (error) {
    console.error(`[cron] ${label} failed`, error);
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

export async function handleCronRoute(
  request: Request,
  label: string,
  handler: () => Promise<Record<string, unknown>>,
): Promise<Response> {
  if (!validateCronSecret(request)) {
    return cronResponse({ ok: false, message: "Unauthorized." }, 401);
  }

  try {
    const body = await handler();
    const ok = body.ok !== false;
    return cronResponse({ ...body, ok });
  } catch (error) {
    console.error(`[cron] ${label} failed`, error);
    const message = error instanceof Error ? error.message : "Cron execution failed.";
    return cronResponse({ ok: false, message }, 500);
  }
}
