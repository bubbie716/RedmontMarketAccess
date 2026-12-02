import { timingSafeEqual } from "node:crypto";
import { Pool } from "pg";

type PgErrorDetails = {
  name?: unknown;
  message?: unknown;
  code?: unknown;
  errno?: unknown;
  syscall?: unknown;
  hostname?: unknown;
  port?: unknown;
};

function matchesSecret(candidate: string, expected: string): boolean {
  const candidateBytes = Buffer.from(candidate);
  const expectedBytes = Buffer.from(expected);
  return (
    candidateBytes.length === expectedBytes.length && timingSafeEqual(candidateBytes, expectedBytes)
  );
}

function safeErrorDetails(error: unknown): PgErrorDetails {
  if (!error || typeof error !== "object") return { message: "Unknown database connection error" };

  const details = error as PgErrorDetails;
  const message = typeof details.message === "string" ? details.message : undefined;
  return {
    name: typeof details.name === "string" ? details.name : undefined,
    message: message?.replace(/\bpostgres(?:ql)?:\/\/\S+/gi, "[redacted connection string]"),
    code: details.code,
    errno: details.errno,
    syscall: details.syscall,
    hostname: details.hostname,
    port: details.port,
  };
}

export async function handlePostgresProbe(
  request: Request,
  connectionString?: string,
  probeToken?: string,
): Promise<Response> {
  const expectedToken = probeToken?.trim();
  const suppliedToken = request.headers.get("x-db-probe-token") ?? "";

  if (!expectedToken || !matchesSecret(suppliedToken, expectedToken)) {
    console.warn("[db-probe] rejected request", {
      tokenConfigured: Boolean(expectedToken),
      expectedTokenLength: expectedToken?.length ?? 0,
      suppliedTokenLength: suppliedToken.length,
      rayId: request.headers.get("cf-ray"),
    });
    return new Response("Not found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const startedAt = Date.now();
  let pool: Pool | undefined;
  let ok = false;

  try {
    if (!connectionString) {
      throw new Error("[db-probe] Hyperdrive connection string is unavailable.");
    }
    pool = new Pool({
      connectionString,
      max: 1,
      connectionTimeoutMillis: 8_000,
      idleTimeoutMillis: 1_000,
    });
    await pool.query("SELECT 1 AS probe");
    ok = true;
    console.info("[db-probe] plain pg connection succeeded", {
      durationMs: Date.now() - startedAt,
      rayId: request.headers.get("cf-ray"),
    });
  } catch (error) {
    console.error("[db-probe] plain pg connection failed", {
      ...safeErrorDetails(error),
      durationMs: Date.now() - startedAt,
      rayId: request.headers.get("cf-ray"),
    });
  } finally {
    if (pool) {
      await pool.end().catch((error: unknown) => {
        console.warn("[db-probe] pg pool did not close cleanly", safeErrorDetails(error));
      });
    }
  }

  return Response.json(
    { ok },
    {
      status: ok ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
