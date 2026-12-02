import { AsyncLocalStorage } from "node:async_hooks";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as typeof globalThis & { __rmaPrismaClient?: PrismaClient };
const requestPrisma = new AsyncLocalStorage<PrismaClient>();

type CloudflareDatabaseEnv = {
  HYPERDRIVE?: { connectionString?: string };
};

function normalizeDatabaseUrl(connectionString: string | undefined): string | undefined {
  let url = connectionString?.trim();
  if (!url) return undefined;

  url = url
    .replace(/([?&])channel_binding=require&?/g, "$1")
    .replace(/\?&/, "?")
    .replace(/[?&]$/, "");

  return url;
}

function resolveDatabaseUrl(): string | undefined {
  return normalizeDatabaseUrl(process.env.ROBINHOOD_DATABASE_URL);
}

function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      max: 1,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 30_000,
    }),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

export async function withRequestPrismaClient<T>(
  workerEnv: unknown,
  callback: () => T | Promise<T>,
): Promise<T> {
  const connectionString = normalizeDatabaseUrl(
    (workerEnv as CloudflareDatabaseEnv | null)?.HYPERDRIVE?.connectionString,
  );
  if (!connectionString) return callback();

  const client = createPrismaClient(connectionString);
  try {
    return await requestPrisma.run(client, callback);
  } finally {
    try {
      await client.$disconnect();
    } catch {
      console.warn("[database] Request-scoped Prisma client did not close cleanly.");
    }
  }
}

function getPrismaClient(): PrismaClient {
  const requestScopedClient = requestPrisma.getStore();
  if (requestScopedClient) return requestScopedClient;
  if (globalForPrisma.__rmaPrismaClient) return globalForPrisma.__rmaPrismaClient;

  // Worker secrets are only available during a request. Resolve the connection string
  // lazily, when server code first uses Prisma, instead of when the Worker module loads.
  const databaseUrl =
    resolveDatabaseUrl() ?? "postgresql://unconfigured:unconfigured@127.0.0.1:1/unconfigured";

  globalForPrisma.__rmaPrismaClient = createPrismaClient(databaseUrl);

  return globalForPrisma.__rmaPrismaClient;
}

// Keep the existing `prisma.model.*` call sites while deferring both the Worker
// secret lookup and the database pool creation until the first request uses Prisma.
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const client = getPrismaClient();
    const value = Reflect.get(client, property, client) as unknown;
    return typeof value === "function" ? value.bind(client) : value;
  },
  set(_target, property, value) {
    return Reflect.set(getPrismaClient(), property, value);
  },
});

export function isDatabaseConfigured(): boolean {
  return Boolean(requestPrisma.getStore() || process.env.ROBINHOOD_DATABASE_URL?.trim());
}
