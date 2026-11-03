import type { UserNotificationType as DbNotificationType } from "@prisma/client";
import type { NotificationDmPayload } from "@/lib/discord/notification-dm";
import { prisma } from "@/server/db";
import { assertLiveNotificationTransportAllowed } from "@/server/notification-test-transport";

function logDelivery(message: string, meta?: Record<string, unknown>): void {
  if (process.env.NODE_ENV === "test") return;
  console.info(`[customer-notification-delivery] ${message}`, meta ?? {});
}

export type DeliverCustomerNotificationDmInput = {
  notificationId: string;
  userId: string;
  type: DbNotificationType;
  title: string;
  body: string;
  linkUrl?: string;
  linkLabel?: string;
  embedImageUrl?: string | null;
  actorUserId?: string;
  metadata?: Record<string, unknown>;
  /** Optional pre-built payload for non-standard embeds (e.g. deal room opened). */
  customPayload?: NotificationDmPayload;
};

async function deliverCustomPayloadDm(
  userId: string,
  payload: NotificationDmPayload,
): Promise<{ sent: boolean; reason?: string }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { discordId: true },
  });
  const discordUserId = user?.discordId?.trim();
  if (!discordUserId) {
    return { sent: false, reason: "no_discord_id" };
  }

  const { sendDiscordNotificationDm } = await import("@/server/discord-dm.service");
  try {
    const result = await sendDiscordNotificationDm(discordUserId, payload);
    if (!result.sent) {
      return { sent: false, reason: "not_configured" };
    }
    return { sent: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return { sent: false, reason: message };
  }
}

async function markDiscordDelivered(notificationId: string): Promise<void> {
  await prisma.userNotification.update({
    where: { id: notificationId },
    data: { discordNotifiedAt: new Date() },
  });
}

/** Delivers a customer Discord DM with prefs, audit, retry, and delivery tracking. */
export async function deliverCustomerNotificationDm(
  input: DeliverCustomerNotificationDmInput,
): Promise<{ sent: boolean; reason?: string; skipped?: boolean }> {
  assertLiveNotificationTransportAllowed("deliverCustomerNotificationDm");
  const { isDiscordLiveDeliveryDisabledAsync } = await import(
    "@/lib/discord/discord-delivery-guard"
  );
  if (await isDiscordLiveDeliveryDisabledAsync()) {
    logDelivery("Discord DM skipped — platform delivery silenced", {
      userId: input.userId,
      notificationId: input.notificationId,
    });
    return { sent: false, reason: "platform_disabled", skipped: true };
  }
  try {
    // Redmont Market Access has no Bank settings model. Product notification preferences can
    // be added here when Redmont Market Access exposes them; until then, eligible events are
    // delivered consistently rather than consulting a separate product service.

    const { buildCustomerDmIdempotencyKey } = await import("@/lib/discord/discord-event-envelope");
    const baseOutboxIdempotencyKey = buildCustomerDmIdempotencyKey({
      userId: input.userId,
      type: input.type,
      notificationId: input.notificationId,
    });
    const {
      enqueueCustomerDmOutbox,
      markDiscordOutboxSent,
      markDiscordOutboxHandedOff,
      markDiscordOutboxDead,
      resolveProductOutboxIdempotencyKey,
    } = await import("@/server/discord-outbox.service");
    const outboxIdempotencyKey = resolveProductOutboxIdempotencyKey(
      baseOutboxIdempotencyKey,
      "terminal",
    );
    // Dual-write (feature-flagged): durable Redmont Market Access outbox beside the primary DM.
    await enqueueCustomerDmOutbox({
      notificationId: input.notificationId,
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      linkUrl: input.linkUrl,
      linkLabel: input.linkLabel,
      embedImageUrl: input.embedImageUrl,
      actorUserId: input.actorUserId,
      correlationId: input.notificationId,
    }).catch(() => {});

    let result: { sent: boolean; reason?: string };
    if (input.customPayload) {
      result = await deliverCustomPayloadDm(input.userId, input.customPayload);
      if (!result.sent) {
        const { dispatchNotificationDm } = await import(
          "@/server/notification-discord-dispatch.service"
        );
        const fallback = await dispatchNotificationDm({
          userId: input.userId,
          title: input.title,
          body: input.body,
          linkUrl: input.linkUrl,
          linkLabel: input.linkLabel,
          eventType: input.type,
          metadata: input.metadata,
          correlationId: input.notificationId,
        });
        result = { sent: fallback.sent, reason: fallback.reason };
      }
    } else {
      const { dispatchNotificationDm } = await import(
        "@/server/notification-discord-dispatch.service"
      );
      const dispatch = await dispatchNotificationDm({
        userId: input.userId,
        title: input.title,
        body: input.body,
        linkUrl: input.linkUrl,
        linkLabel: input.linkLabel,
        embedImageUrl: input.embedImageUrl,
        eventType: input.type,
        metadata: input.metadata,
        correlationId: input.notificationId,
      });
      result = { sent: dispatch.sent, reason: dispatch.reason };
    }

    if (result.sent) {
      await markDiscordDelivered(input.notificationId);
      await markDiscordOutboxSent(outboxIdempotencyKey);
      logDelivery("DM sent", {
        userId: input.userId,
        type: input.type,
        notificationId: input.notificationId,
      });
      return { sent: true };
    }

    logDelivery("DM not sent", {
      userId: input.userId,
      type: input.type,
      notificationId: input.notificationId,
      reason: result.reason,
    });

    const { recordCustomerDmDeliveryFailure, isRetryableDeliveryFailure } = await import(
      "@/server/notification-delivery-audit.service"
    );
    const retryable = isRetryableDeliveryFailure(result.reason);

    if (retryable) {
      const entityId =
        typeof input.metadata?.referenceCode === "string"
          ? input.metadata.referenceCode
          : input.notificationId;
      const { enqueueCustomerDmRetry } = await import("@/server/notification-retry-queue.service");
      await enqueueCustomerDmRetry({
        userId: input.userId,
        payload: {
          title: input.title,
          body: input.body,
          linkUrl: input.linkUrl ?? "/terminal",
          linkLabel: input.linkLabel,
          notificationId: input.notificationId,
        },
        dedupeKey: `customer-dm:${input.userId}:${input.type}:${entityId}`,
        sourceAction: input.type,
        sourceEntityId: entityId,
        reason: result.reason,
      });
      // Legacy retry queue owns redelivery — outbox worker must not double-send.
      await markDiscordOutboxHandedOff(outboxIdempotencyKey, result.reason);
    } else {
      await markDiscordOutboxDead(outboxIdempotencyKey, result.reason);
      await recordCustomerDmDeliveryFailure({
        userId: input.userId,
        title: input.title,
        reason: result.reason ?? "not_sent",
        retryable: false,
        source: "SYSTEM",
        sourceAction: input.type,
        entityId: input.notificationId,
        metadata: {
          notificationId: input.notificationId,
          notificationType: input.type,
          permanentFailure: true,
          ...input.metadata,
        },
      });
    }

    return { sent: false, reason: result.reason };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    logDelivery("DM delivery failed", {
      userId: input.userId,
      type: input.type,
      notificationId: input.notificationId,
      error: message,
    });
    return { sent: false, reason: message };
  }
}

/** Discord API calls must not block Redmont Market Access actions — deliver in the background. */
export function scheduleDeliverCustomerNotificationDm(
  input: DeliverCustomerNotificationDmInput,
): void {
  void deliverCustomerNotificationDm(input).catch((error) => {
    logDelivery("background DM delivery failed", {
      userId: input.userId,
      type: input.type,
      notificationId: input.notificationId,
      error: error instanceof Error ? error.message : String(error),
    });
  });
}
