import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as typeof globalThis & { __rmaPrismaClient?: PrismaClient };

function resolveDatabaseUrl(): string | undefined {
  let url = process.env.ROBINHOOD_DATABASE_URL?.trim();
  if (!url) return undefined;

  url = url
    .replace(/([?&])channel_binding=require&?/g, "$1")
    .replace(/\?&/, "?")
    .replace(/[?&]$/, "");

  return url;
}

function getPrismaClient(): PrismaClient {
  if (globalForPrisma.__rmaPrismaClient) return globalForPrisma.__rmaPrismaClient;

  // Worker secrets are only available during a request. Resolve the connection string
  // lazily, when server code first uses Prisma, instead of when the Worker module loads.
  const databaseUrl =
    resolveDatabaseUrl() ?? "postgresql://unconfigured:unconfigured@127.0.0.1:1/unconfigured";

  globalForPrisma.__rmaPrismaClient = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: databaseUrl,
      // Each Cloudflare Worker isolate has its own pool. Keep this small for
      // Supabase's transaction pooler to avoid multiplying connections at the edge.
      max: 1,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 30_000,
    }),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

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
  return Boolean(process.env.ROBINHOOD_DATABASE_URL?.trim());
}
