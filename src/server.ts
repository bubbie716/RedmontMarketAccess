import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { withRequestPrismaClient } from "./server/db";
import { handlePostgresProbe } from "./server/postgres-probe";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

type ProbeWorkerEnv = {
  HYPERDRIVE?: { connectionString?: string };
  DB_PROBE_TOKEN?: string;
};

function isCloudflareWorkersRuntime(request: Request): boolean {
  const runtimeGlobal = globalThis as typeof globalThis & {
    WebSocketPair?: unknown;
    navigator?: { userAgent?: string };
  };
  const cloudflareRequest = request as Request & { cf?: unknown };

  return (
    typeof runtimeGlobal.WebSocketPair === "function" ||
    runtimeGlobal.navigator?.userAgent?.includes("Cloudflare-Workers") === true ||
    cloudflareRequest.cf !== undefined
  );
}

let serverEntryPromise: Promise<ServerEntry> | undefined;

const LOCAL_TREASURY_POLL_INTERVAL_MS = 20_000;
const localPollerGlobal = globalThis as typeof globalThis & {
  __rmaLocalTreasuryPollerStarted?: boolean;
};

function startLocalTreasuryPoller(): void {
  if (process.env.NODE_ENV !== "development" || localPollerGlobal.__rmaLocalTreasuryPollerStarted) {
    return;
  }

  localPollerGlobal.__rmaLocalTreasuryPollerStarted = true;
  console.info("[local Treasury poller] scheduled; checking every 20 seconds.");

  let pollInProgress = false;
  const poll = async (): Promise<void> => {
    if (pollInProgress) return;
    pollInProgress = true;
    try {
      const { pollTreasuryDeposits } = await import("./server/terminal-cash-management.service");
      const result = await pollTreasuryDeposits();
      if (result.ok) {
        console.info("[local Treasury poller] completed", {
          scanned: result.scanned,
          credited: result.credited,
          verified: result.verified,
        });
      }
    } catch {
      // Keep local development logs free of connection details and API credentials.
      console.warn(
        "[local Treasury poller] check failed; verify the database and Treasury settings.",
      );
    } finally {
      pollInProgress = false;
    }
  };

  void poll();
  const timer = setInterval(() => void poll(), LOCAL_TREASURY_POLL_INTERVAL_MS);
  timer.unref?.();
}

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!body.includes('"unhandled":true') || !body.includes('"message":"HTTPError"')) {
    return response;
  }

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const isCloudflareRuntime = isCloudflareWorkersRuntime(request);
    let requestEnv: ProbeWorkerEnv | undefined =
      env && typeof env === "object" ? (env as ProbeWorkerEnv) : undefined;

    if (isCloudflareRuntime) {
      try {
        const cloudflareWorkers = await import("cloudflare:workers");
        requestEnv = cloudflareWorkers.env as ProbeWorkerEnv;
      } catch {
        // Keep Cloudflare requests fail-closed if the native bindings module is unavailable.
        requestEnv = undefined;
      }
    }

    const probeToken = requestEnv?.DB_PROBE_TOKEN;

    const pathname = new URL(request.url).pathname;
    startLocalTreasuryPoller();
    try {
      const response = await withRequestPrismaClient(
        requestEnv,
        async (connectionString) => {
          if (pathname === "/api/cron/terminal-db-probe") {
            if (request.method !== "POST") {
              return new Response("Not found", {
                status: 404,
                headers: { "Cache-Control": "no-store" },
              });
            }
            return handlePostgresProbe(request, connectionString, probeToken);
          }

          const handler = await getServerEntry();
          return handler.fetch(request, env, ctx);
        },
        {
          requireHyperdrive: isCloudflareRuntime,
          nativeHyperdriveAvailable: isCloudflareRuntime && Boolean(requestEnv?.HYPERDRIVE),
          resolvedProbeTokenAvailable: Boolean(probeToken?.trim()),
        },
      );
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
