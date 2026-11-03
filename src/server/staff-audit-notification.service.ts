import { staffAuditProductToSource } from "@/lib/discord/discord-event-envelope";
import {
  isDiscordProductAwareRoutingEnabled,
  resolveDiscordEventDefinition,
} from "@/lib/discord/discord-event-registry";
import { formatStaffAuditMessage } from "@/lib/staff-audit/staff-audit-format";
import type { SendStaffAuditMessageInput } from "@/lib/staff-audit/staff-audit-types";
import { formatRobinhoodUserHandle } from "@/lib/auth/user-display";
import { prisma } from "@/server/db";
import { dispatchStaffAuditDiscordMessage } from "@/server/staff-audit-discord-dispatch.service";

const DEDUPE_TTL_MS = 10_000;
const recentDedupeKeys = new Map<string, number>();

function logStaffAudit(message: string, meta?: Record<string, unknown>): void {
  if (process.env.NODE_ENV === "test") return;
  console.info(`[staff-audit] ${message}`, meta ?? {});
}

function shouldSkipDuplicate(dedupeKey: string | undefined): boolean {
  if (!dedupeKey) return false;
  const now = Date.now();
  const last = recentDedupeKeys.get(dedupeKey);
  if (last && now - last < DEDUPE_TTL_MS) return true;
  recentDedupeKeys.set(dedupeKey, now);

  if (recentDedupeKeys.size > 200) {
    for (const [key, ts] of recentDedupeKeys) {
      if (now - ts > DEDUPE_TTL_MS) recentDedupeKeys.delete(key);
    }
  }

  return false;
}

export async function resolveStaffAuditActorName(
  actorUserId: string | undefined,
  actorName?: string,
  actorDiscordId?: string,
): Promise<string> {
  const trimmed = actorName?.trim();
  if (trimmed) return trimmed.slice(0, 100);
  if (!actorUserId) {
    return actorDiscordId ? `Discord ID ${actorDiscordId}` : "System";
  }

  const user = await prisma.user.findUnique({
    where: { id: actorUserId },
    select: { discordUsername: true, minecraftUsername: true, discordId: true },
  });
  if (!user) return "Unknown user";

  const discordId = actorDiscordId ?? user.discordId;
  const suffix = discordId ? ` (Discord ID ${discordId})` : "";
  return `${formatRobinhoodUserHandle(user)}${suffix}`.slice(0, 120);
}

/** Build the single plain-text staff audit line. */
export function buildStaffAuditPayload(
  input: SendStaffAuditMessageInput & { actorLabel: string },
): string {
  return formatStaffAuditMessage(input);
}

export async function sendStaffAuditMessageAsync(
  input: SendStaffAuditMessageInput,
): Promise<{ sent: boolean; reason?: string }> {
  // Await the DB-backed gate — sync cache fails open on cold instances and can
  // still deliver staff audits (e.g. Terminal funding) after Discord is silenced.
  const { isDiscordLiveDeliveryDisabledAsync } = await import(
    "@/lib/discord/discord-delivery-guard"
  );
  if (await isDiscordLiveDeliveryDisabledAsync()) {
    logStaffAudit("skipped — Discord live delivery disabled", {
      product: input.product,
      action: input.action,
    });
    return { sent: false, reason: "disabled" };
  }

  if (shouldSkipDuplicate(input.dedupeKey)) {
    logStaffAudit("skipped duplicate", { dedupeKey: input.dedupeKey });
    return { sent: false, reason: "duplicate" };
  }

  const actorLabel = await resolveStaffAuditActorName(
    input.actorUserId,
    input.actorName,
    input.actorDiscordId,
  );
  const content = buildStaffAuditPayload({ ...input, actorLabel });

  const {
    enqueueStaffAuditOutbox,
    markDiscordOutboxSent,
    markDiscordOutboxDead,
    resolveProductOutboxIdempotencyKey,
  } = await import("@/server/discord-outbox.service");
  const {
    buildStaffAuditIdempotencyKey,
    resolveOutboxTargetBot,
    staffAuditProductToSource,
  } = await import("@/lib/discord/discord-event-envelope");
  const baseOutboxIdempotencyKey = buildStaffAuditIdempotencyKey(
    input.dedupeKey,
    `${input.action}:${input.actorUserId ?? "system"}`,
  );
  const productSourceEarly = staffAuditProductToSource(input.product);
  let earlyChannel: "staff_ops" | "security_audit" | "delivery_alert" = "staff_ops";
  if (isDiscordProductAwareRoutingEnabled() && input.eventType) {
    try {
      const def = resolveDiscordEventDefinition(input.eventType);
      if (
        def.channelClass === "security_audit" ||
        def.channelClass === "delivery_alert" ||
        def.channelClass === "staff_ops"
      ) {
        earlyChannel = def.channelClass;
      }
    } catch {
      /* keep staff_ops */
    }
  }
  const productTargetBot = resolveOutboxTargetBot({
    product: productSourceEarly,
    channelClass: earlyChannel,
    eventType: input.eventType?.trim() || input.action,
  });
  const outboxIdempotencyKey = resolveProductOutboxIdempotencyKey(
    baseOutboxIdempotencyKey,
    productTargetBot,
  );
  // Dual-write (feature-flagged): durable outbox beside the primary staff dispatch.
  void enqueueStaffAuditOutbox({
    product: input.product,
    action: input.action,
    eventType: input.eventType,
    content,
    actorUserId: input.actorUserId,
    severity: input.severity,
    dedupeKey: input.dedupeKey,
    correlationId: input.dedupeKey,
    actorLabel,
    internalUrl: input.internalUrl,
  }).catch(() => {});

  const productSource = productSourceEarly;
  const channelClass = earlyChannel;

  const result = await dispatchStaffAuditDiscordMessage(content, {
    product: productSource,
    channelClass,
  });

  if (!result.sent) {
    logStaffAudit("Discord message not sent", {
      product: input.product,
      action: input.action,
      reason: result.reason,
    });
    const { recordStaffAuditMessageFailure } = await import(
      "@/server/notification-delivery-audit.service"
    );
    void recordStaffAuditMessageFailure({
      actorUserId: input.actorUserId,
      product: input.product,
      action: input.action,
      reason: result.reason ?? "not_sent",
      metadata: { dedupeKey: input.dedupeKey ?? null },
    });
    // Leave PENDING for outbox worker when channel/config may recover; permanent local skips go DEAD.
    if (
      result.reason === "duplicate" ||
      result.reason === "disabled" ||
      result.reason === "disabled_in_test"
    ) {
      void markDiscordOutboxDead(outboxIdempotencyKey, result.reason).catch(() => {});
    }
    return { sent: false, reason: result.reason };
  }

  void markDiscordOutboxSent(outboxIdempotencyKey).catch(() => {});
  logStaffAudit("Discord message sent", {
    product: input.product,
    action: input.action,
    via: result.via,
  });
  return { sent: true };
}

/** Fire-and-forget staff audit Discord message. Never throws. */
export function sendStaffAuditMessage(input: SendStaffAuditMessageInput): void {
  void sendStaffAuditMessageAsync(input).catch((error) => {
    console.error("[staff-audit] dispatch failed", error);
  });
}

/** Test helper — clears in-memory dedupe cache. */
export function resetStaffAuditDedupeCacheForTests(): void {
  recentDedupeKeys.clear();
}
