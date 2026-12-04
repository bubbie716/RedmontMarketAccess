import type { AuditEntityType, Prisma } from "@prisma/client";
import type { AuditLogFilters, AuditLogPage, AuditLogRow, WriteAuditLogInput } from "@/lib/internal/audit.types";
import { formatRobinhoodUserHandle } from "@/lib/auth/user-display";
import { prisma } from "@/server/db";

type AuditRowRecord = Prisma.AuditLogGetPayload<{
  include: { actor: { select: { discordUsername: true; minecraftUsername: true } } };
}>;

type AuditLogWriteClient = Pick<Prisma.TransactionClient, "auditLog">;

function mapAuditRow(row: AuditRowRecord, targetUsername: string | null): AuditLogRow {
  const metadata =
    row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : null;
  const source = metadata?.source;
  return {
    id: row.id,
    actorUserId: row.actorUserId,
    actorDiscordId: row.actorDiscordId,
    actorUsername: row.actor
      ? formatRobinhoodUserHandle(row.actor)
      : row.actorDiscordId
        ? "Discord ID " + row.actorDiscordId
        : source === "CRON"
          ? "Treasury poll"
          : source === "SYSTEM"
            ? "System"
            : "Unknown actor",
    targetUserId: row.targetUserId,
    targetUsername,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    description: row.description,
    metadata,
    createdAt: row.createdAt.toISOString(),
  };
}

function buildAuditMetadata(input: WriteAuditLogInput): Record<string, unknown> {
  return {
    source: input.metadata?.source ?? "OPERATOR",
    severity: input.metadata?.severity ?? "info",
    timestamp: new Date().toISOString(),
    ...input.metadata,
  };
}

function buildAuditLogData(
  input: WriteAuditLogInput,
  metadata: Record<string, unknown>,
) {
  const actorUserId = input.actorUserId?.trim() || null;
  const actorDiscordId = input.actorDiscordId?.trim() || null;
  const systemSource = metadata.source === "CRON" || metadata.source === "SYSTEM";
  if (!actorUserId && !actorDiscordId && !systemSource) {
    throw new Error("An audit event requires a Discord actor ID or an RMA user ID.");
  }

  return {
    ...(actorUserId ? { actorUserId } : {}),
    ...(actorDiscordId ? { actorDiscordId } : {}),
    targetUserId: input.targetUserId ?? null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    description: input.description,
    metadata: metadata as Prisma.InputJsonValue,
  };
}

export async function writeAuditLogInTransaction(
  client: AuditLogWriteClient,
  input: WriteAuditLogInput,
): Promise<Record<string, unknown>> {
  const metadata = buildAuditMetadata(input);
  await client.auditLog.create({ data: buildAuditLogData(input, metadata) });
  return metadata;
}

export async function notifyAuditLogAfterCommit(
  input: WriteAuditLogInput,
  metadata: Record<string, unknown>,
): Promise<void> {
  try {
    const { notifyDiscordFromAuditLog } = await import("@/lib/staff-audit/audit-log-discord-bridge");
    await notifyDiscordFromAuditLog({ ...input, metadata });
  } catch (error) {
    console.error("[audit] Redmont Market Access staff notification failed", error);
  }
}

export async function writeAuditLog(input: WriteAuditLogInput): Promise<void> {
  const metadata = await writeAuditLogInTransaction(prisma, input);
  await notifyAuditLogAfterCommit(input, metadata);
}

const MEANINGFUL_VIEW_EXCLUDED_ACTIONS = ["ROBINHOOD_RELATIONSHIP_RECOMMENDATION_VIEWED"];

function buildAuditWhere(filters: AuditLogFilters): Prisma.AuditLogWhereInput {
  const and: Prisma.AuditLogWhereInput[] = [];
  const q = filters.q?.trim();
  if (q) {
    and.push({
      OR: [
        { description: { contains: q, mode: "insensitive" } },
        { action: { contains: q, mode: "insensitive" } },
        { actor: { discordUsername: { contains: q, mode: "insensitive" } } },
      ],
    });
  }

  if (filters.actor?.trim()) {
    and.push({ actor: { discordUsername: { contains: filters.actor.trim(), mode: "insensitive" } } });
  }
  if (filters.action) and.push({ action: filters.action });
  if (filters.entityType) and.push({ entityType: filters.entityType });
  if (filters.entityId) and.push({ entityId: filters.entityId });
  if (filters.actorUserId) and.push({ actorUserId: filters.actorUserId });
  if (filters.targetUserId) and.push({ targetUserId: filters.targetUserId });
  if (filters.from) and.push({ createdAt: { gte: new Date(filters.from) } });
  if (filters.to) and.push({ createdAt: { lte: new Date(filters.to) } });
  if (filters.view !== "all") and.push({ action: { notIn: MEANINGFUL_VIEW_EXCLUDED_ACTIONS } });

  if (filters.category && filters.category !== "other") {
    const contains = filters.category === "crypto"
      ? ["CRYPTO"]
      : filters.category === "trading"
        ? ["ORDER", "PORTFOLIO", "SCHEDULED_TRADE"]
        : filters.category === "access"
          ? ["USER", "ROLE", "ACCOUNT", "CONSENT"]
          : filters.category === "jobs"
            ? ["JOB", "RECONCILIATION"]
            : filters.category === "alerts"
              ? ["DISCORD", "NOTIFICATION"]
              : [];
    if (contains.length > 0) {
      and.push({ OR: contains.map((word) => ({ action: { contains: word, mode: "insensitive" } })) });
    }
  }

  return and.length > 0 ? { AND: and } : {};
}

async function resolveTargetUsernames(rows: { targetUserId: string | null }[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.map((row) => row.targetUserId).filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return new Map();
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, discordUsername: true, minecraftUsername: true },
  });
  return new Map(users.map((user) => [user.id, formatRobinhoodUserHandle(user)]));
}

async function mapAuditRows(rows: AuditRowRecord[]): Promise<AuditLogRow[]> {
  const targetMap = await resolveTargetUsernames(rows);
  return rows.map((row) => mapAuditRow(row, row.targetUserId ? targetMap.get(row.targetUserId) ?? null : null));
}

const auditInclude = {
  actor: { select: { discordUsername: true, minecraftUsername: true } },
} as const;

export async function listRecentAuditLogs(limit = 25): Promise<AuditLogRow[]> {
  const rows = await prisma.auditLog.findMany({
    include: auditInclude,
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return mapAuditRows(rows);
}

export async function queryAuditLogs(filters: AuditLogFilters, limit = 50): Promise<AuditLogPage> {
  const pageSize = Math.min(Math.max(filters.limit ?? limit, 1), 200);
  const offset = Math.max(filters.offset ?? 0, 0);
  const rows = await prisma.auditLog.findMany({
    where: buildAuditWhere(filters),
    include: auditInclude,
    orderBy: { createdAt: "desc" },
    take: pageSize + 1,
    skip: offset,
  });
  const hasMore = rows.length > pageSize;
  return {
    rows: await mapAuditRows(hasMore ? rows.slice(0, pageSize) : rows),
    offset,
    limit: pageSize,
    hasMore,
  };
}

export async function listAuditLogsForTarget(
  entityType: AuditEntityType,
  entityId: string,
  limit = 50,
): Promise<AuditLogRow[]> {
  const rows = await prisma.auditLog.findMany({
    where: { OR: [{ entityType, entityId }, { targetUserId: entityId }] },
    include: auditInclude,
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return mapAuditRows(rows);
}
