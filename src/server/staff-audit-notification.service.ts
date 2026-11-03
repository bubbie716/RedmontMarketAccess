import { staffAuditProductToSource } from "@/lib/discord/discord-event-envelope";
import { formatStaffAuditMessage } from "@/lib/staff-audit/staff-audit-format";
import type { SendStaffAuditMessageInput } from "@/lib/staff-audit/staff-audit-types";
import { formatRobinhoodUserHandle } from "@/lib/auth/user-display";
import { prisma } from "@/server/db";
import { dispatchStaffAuditDiscordMessage } from "@/server/staff-audit-discord-dispatch.service";

const DEDUPE_TTL_MS = 10_000;
const recentlyHandledDedupeKeys = new Map<string, number>();
const pendingDedupeKeys = new Set<string>();

function logStaffAudit(message: string, meta?: Record<string, unknown>): void {
  if (process.env.NODE_ENV === "test") return;
  console.info(`[staff-audit] ${message}`, meta ?? {});
}

function reserveDedupeKey(dedupeKey: string | undefined): boolean {
  if (!dedupeKey) return false;
  const now = Date.now();
  const last = recentlyHandledDedupeKeys.get(dedupeKey);
  if (last && now - last < DEDUPE_TTL_MS) return true;
  if (pendingDedupeKeys.has(dedupeKey)) return true;
  pendingDedupeKeys.add(dedupeKey);

  if (recentlyHandledDedupeKeys.size > 200) {
    for (const [key, ts] of recentlyHandledDedupeKeys) {
      if (now - ts > DEDUPE_TTL_MS) recentlyHandledDedupeKeys.delete(key);
    }
  }

  return false;
}

function markDedupeKeyHandled(dedupeKey: string | undefined): void {
  if (dedupeKey) recentlyHandledDedupeKeys.set(dedupeKey, Date.now());
}

function releaseDedupeKey(dedupeKey: string | undefined): void {
  if (dedupeKey) pendingDedupeKeys.delete(dedupeKey);
}

function isDeliveryFailureNotice(input: SendStaffAuditMessageInput): boolean {
  return input.eventType?.trim() === "STAFF_AUDIT_MESSAGE_FAILED";
}

async function recordStaffAuditDeliveryFailure(
  input: SendStaffAuditMessageInput,
  reason: string,
): Promise<void> {
  if (isDeliveryFailureNotice(input)) return;
  try {
    const { recordStaffAuditMessageFailure } = await import(
      "@/server/notification-delivery-audit.service"
    );
    await recordStaffAuditMessageFailure({
      product: input.product,
      action: input.action,
      reason,
      entityId: input.dedupeKey,
      metadata: { dedupeKey: input.dedupeKey ?? null },
    });
  } catch (error) {
    logStaffAudit("failed to record delivery failure", {
      action: input.action,
      error: error instanceof Error ? error.message : String(error),
    });
  }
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

  if (reserveDedupeKey(input.dedupeKey)) {
    logStaffAudit("skipped duplicate", { dedupeKey: input.dedupeKey });
    return { sent: false, reason: "duplicate" };
  }

  try {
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
    } = await import("@/server/discord-outbox.service");
    const { staffAuditProductToSource } = await import("@/lib/discord/discord-event-envelope");
    const productSource = staffAuditProductToSource(input.product);
    const channelClass = "staff_ops" as const;
    // Wait for the outbox row before dispatching. Otherwise the direct send can
    // mark "sent" before this insert finishes and the worker later posts a duplicate.
    const outbox = await enqueueStaffAuditOutbox({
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
    });

    let result: { sent: boolean; via: "direct" | "bot" | "none"; reason?: string };
    try {
      result = await dispatchStaffAuditDiscordMessage(content, {
        product: productSource,
        channelClass,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      logStaffAudit("Discord dispatch threw", { product: input.product, action: input.action, error: reason });
      if (outbox) {
        markDedupeKeyHandled(input.dedupeKey);
        logStaffAudit("retry queued after dispatch error", { action: input.action, outboxId: outbox.rowId });
        return { sent: false, reason };
      }
      await recordStaffAuditDeliveryFailure(input, reason);
      return { sent: false, reason };
    }

    if (!result.sent) {
      logStaffAudit("Discord message not sent", {
        product: input.product,
        action: input.action,
        reason: result.reason,
      });
      if (
        result.reason === "duplicate" ||
        result.reason === "disabled" ||
        result.reason === "disabled_in_test"
      ) {
        if (outbox) await markDiscordOutboxDead(outbox.idempotencyKey, result.reason);
        return { sent: false, reason: result.reason };
      }

      if (outbox) {
        // The primary send failed, but the durable retry is pending. Wait for
        // the worker's final result before reporting this as a failed audit.
        markDedupeKeyHandled(input.dedupeKey);
        logStaffAudit("direct send failed; queued for retry", {
          product: input.product,
          action: input.action,
          reason: result.reason,
          outboxId: outbox.rowId,
        });
        return { sent: false, reason: result.reason };
      }

      await recordStaffAuditDeliveryFailure(input, result.reason ?? "not_sent");
      return { sent: false, reason: result.reason };
    }

    markDedupeKeyHandled(input.dedupeKey);
    if (outbox) await markDiscordOutboxSent(outbox.idempotencyKey);
    logStaffAudit("Discord message sent", {
      product: input.product,
      action: input.action,
      via: result.via,
    });
    return { sent: true };
  } finally {
    releaseDedupeKey(input.dedupeKey);
  }
}

/** Fire-and-forget staff audit Discord message. Never throws. */
export function sendStaffAuditMessage(input: SendStaffAuditMessageInput): void {
  void sendStaffAuditMessageAsync(input).catch((error) => {
    console.error("[staff-audit] dispatch failed", error);
  });
}

/** Test helper — clears in-memory dedupe cache. */
export function resetStaffAuditDedupeCacheForTests(): void {
  recentlyHandledDedupeKeys.clear();
  pendingDedupeKeys.clear();
}
