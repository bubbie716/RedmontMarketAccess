import type { UserNotificationDmInput } from "@/server/bot-notification-delivery.service";
import { assertLiveNotificationTransportAllowed } from "@/server/notification-test-transport";
import { isRobinhoodCustomerNotification } from "@/lib/discord/discord-event-registry";
import { isDiscordTerminalDeliveryEnabled } from "@/lib/discord/discord-event-envelope";

function logDispatch(message: string, meta?: Record<string, unknown>): void {
  if (process.env.NODE_ENV === "test") return;
  console.info(`[notification-dispatch] ${message}`, meta ?? {});
}

async function directDelivery(
  input: UserNotificationDmInput,
): Promise<{ sent: boolean; reason?: string }> {
  const { deliverUserNotificationDm } = await import("@/server/bot-notification-delivery.service");
  return deliverUserNotificationDm(input);
}

export async function dispatchNotificationDm(
  input: UserNotificationDmInput,
): Promise<{ sent: boolean; via: "bot" | "direct" | "none"; reason?: string }> {
  if (!isDiscordTerminalDeliveryEnabled()) {
    return { sent: false, via: "none", reason: "robinhood_delivery_disabled" };
  }
  if (!isRobinhoodCustomerNotification(input.eventType)) {
    return { sent: false, via: "none", reason: "non_robinhood_notification_refused" };
  }
  assertLiveNotificationTransportAllowed("dispatchNotificationDm");
  const { isDiscordLiveDeliveryDisabledAsync } = await import(
    "@/lib/discord/discord-delivery-guard"
  );
  if (await isDiscordLiveDeliveryDisabledAsync()) {
    return { sent: false, via: "none", reason: "platform_disabled" };
  }
  try {
    const direct = await directDelivery(input);
    if (direct.sent) {
      logDispatch("direct delivery sent", { userId: input.userId, title: input.title });
      return { sent: true, via: "direct" };
    }

    logDispatch("direct delivery failed", {
      userId: input.userId,
      title: input.title,
      reason: direct.reason,
    });

    return { sent: false, via: "none", reason: direct.reason };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logDispatch("dispatch error", { userId: input.userId, title: input.title, error: message });
    return { sent: false, via: "none", reason: message };
  }
}

/** Discord API calls must not block Redmont Market Access actions — deliver in the background. */
export function scheduleDispatchNotificationDm(input: UserNotificationDmInput): void {
  void dispatchNotificationDm(input).catch((error) => {
    logDispatch("background dispatch failed", {
      userId: input.userId,
      title: input.title,
      error: error instanceof Error ? error.message : String(error),
    });
  });
}
