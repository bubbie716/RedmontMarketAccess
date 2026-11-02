import { Prisma } from "@prisma/client";
import type { RobinhoodUser } from "@/lib/auth/types";
import { formatRobinhoodUserHandle } from "@/lib/auth/user-display";
import { canBypassMaintenanceMode, isRobinhoodAdmin } from "@/lib/auth/permissions";
import type { SiteKey } from "@/config/sites";
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  PLATFORM_SETTING_KEYS,
  emptyMaintenanceScopeFlags,
  emptyMaintenanceScopeStartedAt,
  getActiveMaintenanceScopes,
  isAnyMaintenanceScopeActive,
  isMaintenanceActiveForSite,
  type MaintenanceModeSettings,
  type MaintenanceModeState,
  type MaintenanceScope,
  type MaintenanceScopeFlags,
} from "@/lib/platform/maintenance-types";
import { getRmaDiscordBotConfig } from "@/server/discord-bot-config";
import { isDatabaseConfigured, prisma } from "@/server/db";
import { requireRobinhoodAdmin } from "@/server/permissions.service";

const MAINTENANCE_ENTITY_ID = "robinhood-maintenance";
const DISCORD_DELIVERY_SETTING_KEY = "discordLiveDeliveryEnabled";
const MAINTENANCE_KEYS = [
  PLATFORM_SETTING_KEYS.maintenanceModeEnabled,
  PLATFORM_SETTING_KEYS.maintenanceModeTerminalEnabled,
  PLATFORM_SETTING_KEYS.maintenanceModeMessage,
  PLATFORM_SETTING_KEYS.maintenanceModeStartedAt,
  PLATFORM_SETTING_KEYS.maintenanceModeTerminalStartedAt,
  PLATFORM_SETTING_KEYS.maintenanceModeUpdatedById,
] as const;
const SCOPE_ENABLED_KEY: Record<MaintenanceScope, keyof typeof PLATFORM_SETTING_KEYS> = {
  sitewide: "maintenanceModeEnabled",
  terminal: "maintenanceModeTerminalEnabled",
};
const SCOPE_STARTED_AT_KEY: Record<MaintenanceScope, keyof typeof PLATFORM_SETTING_KEYS> = {
  sitewide: "maintenanceModeStartedAt",
  terminal: "maintenanceModeTerminalStartedAt",
};

function asJsonInput(
  value: string | boolean | null,
): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  return value === null ? Prisma.JsonNull : value;
}

let gateCache: { scopes: MaintenanceScopeFlags; expiresAt: number } | null = null;
let stateCache: { value: MaintenanceModeState; expiresAt: number } | null = null;

export function clearMaintenanceModeCache(): void {
  gateCache = null;
  stateCache = null;
}

function parseBoolean(value: unknown): boolean {
  return value === true || value === "true";
}

function parseString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function parseIsoDate(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

type MaintenanceReadClient = Pick<Prisma.TransactionClient, "platformSetting">;

async function readMaintenanceSettings(client: MaintenanceReadClient = prisma) {
  const rows = await client.platformSetting.findMany({
    where: { key: { in: [...MAINTENANCE_KEYS] } },
    select: { key: true, value: true, updatedAt: true },
  });
  return new Map(rows.map((row) => [row.key, { value: row.value, updatedAt: row.updatedAt }]));
}

function parseScopes(settings: Awaited<ReturnType<typeof readMaintenanceSettings>>): MaintenanceScopeFlags {
  return {
    sitewide: parseBoolean(settings.get(PLATFORM_SETTING_KEYS.maintenanceModeEnabled)?.value),
    terminal: parseBoolean(settings.get(PLATFORM_SETTING_KEYS.maintenanceModeTerminalEnabled)?.value),
  };
}

function parseStartedAt(
  settings: Awaited<ReturnType<typeof readMaintenanceSettings>>,
): Record<MaintenanceScope, string | null> {
  return {
    sitewide: parseIsoDate(settings.get(PLATFORM_SETTING_KEYS.maintenanceModeStartedAt)?.value),
    terminal: parseIsoDate(settings.get(PLATFORM_SETTING_KEYS.maintenanceModeTerminalStartedAt)?.value),
  };
}

export async function getMaintenanceScopeFlagsOrThrow(
  client?: MaintenanceReadClient,
): Promise<MaintenanceScopeFlags> {
  const scopes = parseScopes(await readMaintenanceSettings(client));
  if (!client) gateCache = { scopes, expiresAt: Date.now() + 15_000 };
  return scopes;
}

export async function getMaintenanceScopeFlags(): Promise<MaintenanceScopeFlags> {
  if (gateCache && Date.now() < gateCache.expiresAt) return gateCache.scopes;
  try {
    return await getMaintenanceScopeFlagsOrThrow();
  } catch (error) {
    console.error("[maintenance] Failed to read Redmont Market Access maintenance settings; defaulting to OFF", error);
    return emptyMaintenanceScopeFlags();
  }
}

export async function getMaintenanceActiveForSite(siteKey: SiteKey): Promise<boolean> {
  return isMaintenanceActiveForSite(siteKey, await getMaintenanceScopeFlags());
}

export async function getMaintenanceModeGate(): Promise<boolean> {
  return isAnyMaintenanceScopeActive(await getMaintenanceScopeFlags());
}

export function isMaintenanceBypassUser(user: RobinhoodUser | null | undefined): boolean {
  return canBypassMaintenanceMode(user);
}

export async function getMaintenanceModeOrThrow(): Promise<MaintenanceModeState> {
  const settings = await readMaintenanceSettings();
  const scopes = parseScopes(settings);
  const scopeStartedAt = parseStartedAt(settings);
  const updatedById = parseString(settings.get(PLATFORM_SETTING_KEYS.maintenanceModeUpdatedById)?.value) || null;
  const updater = updatedById
    ? await prisma.user.findUnique({
        where: { id: updatedById },
        select: { discordUsername: true, minecraftUsername: true },
      })
    : null;
  const activeScopes = getActiveMaintenanceScopes(scopes);
  const latest = [...settings.values()].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
  const value: MaintenanceModeState = {
    scopes,
    enabled: activeScopes.length > 0,
    activeScopes,
    message: parseString(settings.get(PLATFORM_SETTING_KEYS.maintenanceModeMessage)?.value) || DEFAULT_MAINTENANCE_MESSAGE,
    scopeStartedAt,
    startedAt: activeScopes.map((scope) => scopeStartedAt[scope]).find(Boolean) ?? null,
    updatedAt: latest?.updatedAt.toISOString() ?? null,
    updatedById,
    updatedByUsername: updater ? formatRobinhoodUserHandle(updater) : null,
  };
  stateCache = { value, expiresAt: Date.now() + 10_000 };
  gateCache = { scopes, expiresAt: Date.now() + 15_000 };
  return value;
}

export async function getMaintenanceMode(): Promise<MaintenanceModeState> {
  if (stateCache && Date.now() < stateCache.expiresAt) return stateCache.value;
  try {
    return await getMaintenanceModeOrThrow();
  } catch (error) {
    console.error("[maintenance] Failed to read Redmont Market Access maintenance mode; defaulting to OFF", error);
    return {
      scopes: emptyMaintenanceScopeFlags(),
      enabled: false,
      activeScopes: [],
      message: DEFAULT_MAINTENANCE_MESSAGE,
      scopeStartedAt: emptyMaintenanceScopeStartedAt(),
      startedAt: null,
      updatedAt: null,
      updatedById: null,
      updatedByUsername: null,
    };
  }
}

export async function getMaintenanceModeSettings(): Promise<MaintenanceModeSettings> {
  const { requireAuth } = await import("@/server/auth.service");
  const actor = await requireAuth();
  if (!isRobinhoodAdmin(actor)) throw new Error("FORBIDDEN");
  return { ...(await getMaintenanceMode()), canEdit: true };
}

async function writeSetting(key: string, value: string | boolean | null, actorUserId: string): Promise<void> {
  await prisma.platformSetting.upsert({
    where: { key },
    create: { key, value: asJsonInput(value), updatedById: actorUserId },
    update: { value: asJsonInput(value), updatedById: actorUserId },
  });
}

export async function setMaintenanceScope(
  actorUserId: string,
  input: { scope: MaintenanceScope; enabled: boolean; message?: string; reason: string },
): Promise<MaintenanceModeState> {
  const actor = await requireRobinhoodAdmin();
  if (actor.id !== actorUserId) throw new Error("FORBIDDEN");
  const reason = input.reason.trim();
  if (!reason) throw new Error("BAD_REQUEST:Reason is required");

  const previous = await getMaintenanceMode();
  const message = (input.message ?? previous.message).trim() || DEFAULT_MAINTENANCE_MESSAGE;
  const wasEnabled = previous.scopes[input.scope];
  const startedAt = input.enabled
    ? (wasEnabled ? previous.scopeStartedAt[input.scope] : null) ?? new Date().toISOString()
    : null;

  await Promise.all([
    writeSetting(PLATFORM_SETTING_KEYS[SCOPE_ENABLED_KEY[input.scope]], input.enabled, actorUserId),
    writeSetting(PLATFORM_SETTING_KEYS[SCOPE_STARTED_AT_KEY[input.scope]], startedAt, actorUserId),
    writeSetting(PLATFORM_SETTING_KEYS.maintenanceModeMessage, message, actorUserId),
    writeSetting(PLATFORM_SETTING_KEYS.maintenanceModeUpdatedById, actorUserId, actorUserId),
  ]);
  clearMaintenanceModeCache();

  const { writeAuditLog } = await import("@/server/audit.service");
  await writeAuditLog({
    actorUserId,
    action: input.enabled ? "MAINTENANCE_MODE_ENABLED" : "MAINTENANCE_MODE_DISABLED",
    entityType: "PLATFORM",
    entityId: MAINTENANCE_ENTITY_ID,
    description: `${input.enabled ? "Enabled" : "Disabled"} ${input.scope} maintenance mode`,
    metadata: {
      reason,
      scope: input.scope,
      previousEnabled: wasEnabled,
      newEnabled: input.enabled,
      previousMessage: previous.message,
      newMessage: message,
      actorUserId,
    },
  });
  return getMaintenanceMode();
}

/** Discord owner path for the maintenance slash command, audited with either or both actor IDs. */
export async function setMaintenanceScopeFromDiscord(input: {
  actorDiscordId: string;
  scope: MaintenanceScope;
  enabled: boolean;
  message?: string;
  reason: string;
}): Promise<MaintenanceModeState> {
  const actorDiscordId = input.actorDiscordId.trim();
  const reason = input.reason.trim();
  if (!getRmaDiscordBotConfig().ownerUserIds.has(actorDiscordId)) throw new Error("FORBIDDEN");
  if (!reason || reason.length > 300) throw new Error("BAD_REQUEST:Reason is required (max 300 characters).");
  if (input.message && input.message.length > 1_000) {
    throw new Error("BAD_REQUEST:Maintenance message must be 1,000 characters or fewer.");
  }
  if (!isDatabaseConfigured()) throw new Error("DATABASE_UNAVAILABLE");

  const auditInputBase = await prisma.$transaction(async (tx) => {
    const [actor, settings] = await Promise.all([
      tx.user.findUnique({ where: { discordId: actorDiscordId }, select: { id: true } }),
      readMaintenanceSettings(tx),
    ]);
    const previousScopes = parseScopes(settings);
    const previousMessage =
      parseString(settings.get(PLATFORM_SETTING_KEYS.maintenanceModeMessage)?.value) ||
      DEFAULT_MAINTENANCE_MESSAGE;
    const wasEnabled = previousScopes[input.scope];
    const message =
      input.message === undefined
        ? previousMessage
        : input.message.trim() || DEFAULT_MAINTENANCE_MESSAGE;
    const startedAt = input.enabled
      ? (wasEnabled ? parseStartedAt(settings)[input.scope] : null) ?? new Date().toISOString()
      : null;
    const updatedByValue = actor?.id ?? `discord:${actorDiscordId}`;
    const enabledKey = PLATFORM_SETTING_KEYS[SCOPE_ENABLED_KEY[input.scope]];
    const startedAtKey = PLATFORM_SETTING_KEYS[SCOPE_STARTED_AT_KEY[input.scope]];
    const settingUpdates = [
      [enabledKey, input.enabled],
      [startedAtKey, startedAt],
      [PLATFORM_SETTING_KEYS.maintenanceModeMessage, message],
      [PLATFORM_SETTING_KEYS.maintenanceModeUpdatedById, updatedByValue],
    ] as const;

    for (const [key, value] of settingUpdates) {
      await tx.platformSetting.upsert({
        where: { key },
        create: {
          key,
          value: asJsonInput(value),
          updatedById: actor?.id ?? null,
        },
        update: {
          value: asJsonInput(value),
          updatedById: actor?.id ?? null,
        },
      });
    }

    const auditInput = {
      actorUserId: actor?.id,
      actorDiscordId,
      action: input.enabled ? "MAINTENANCE_MODE_ENABLED" : "MAINTENANCE_MODE_DISABLED",
      entityType: "PLATFORM" as const,
      entityId: MAINTENANCE_ENTITY_ID,
      description: `${input.enabled ? "Enabled" : "Disabled"} ${input.scope} maintenance mode`,
      metadata: {
        source: "DISCORD_BOT",
        severity: "action",
        outcome: "SUCCEEDED",
        reason,
        scope: input.scope,
        previousEnabled: wasEnabled,
        newEnabled: input.enabled,
        previousMessage,
        newMessage: message,
      },
    };
    const { writeAuditLogInTransaction } = await import("@/server/audit.service");
    const metadata = await writeAuditLogInTransaction(tx, auditInput);
    return { auditInput, metadata };
  });

  clearMaintenanceModeCache();
  const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
  await notifyAuditLogAfterCommit(auditInputBase.auditInput, auditInputBase.metadata);
  return getMaintenanceModeOrThrow();
}

export async function setMaintenanceMode(
  actorUserId: string,
  input: { enabled: boolean; message: string; reason: string },
): Promise<MaintenanceModeState> {
  return setMaintenanceScope(actorUserId, { ...input, scope: "sitewide" });
}

export async function getDiscordLiveDeliveryDisabledGate(): Promise<boolean> {
  try {
    const setting = await prisma.platformSetting.findUnique({
      where: { key: DISCORD_DELIVERY_SETTING_KEY },
      select: { value: true },
    });
    return setting?.value === false || setting?.value === "false";
  } catch (error) {
    console.error("[discord-delivery] Failed to read Redmont Market Access delivery setting; defaulting to enabled", error);
    return false;
  }
}
