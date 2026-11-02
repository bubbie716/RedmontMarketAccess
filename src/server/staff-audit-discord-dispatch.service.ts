import type { DiscordChannelClass, DiscordProductSource } from "@/lib/discord/discord-event-envelope";
import { isDiscordLiveDeliveryDisabledAsync } from "@/lib/discord/discord-delivery-guard";
import { terminalStaffAuditChannelId } from "@/lib/discord/discord-channel-routing";
import { dispatchTerminalStaffMessage } from "@/server/terminal-discord-dispatch.service";

export type StaffAuditDispatchOptions = {
  product?: DiscordProductSource;
  channelClass?: DiscordChannelClass;
  /** Explicit destination is still delivered only with Redmont Market Access's own bot. */
  channelId?: string;
  embed?: Record<string, unknown>;
  components?: Record<string, unknown>[];
};

/** Standalone Redmont Market Access dispatcher: non-Redmont Market Access events fail closed. */
export async function dispatchStaffAuditDiscordMessage(
  content: string,
  options?: StaffAuditDispatchOptions,
): Promise<{ sent: boolean; via: "direct" | "bot" | "none"; reason?: string }> {
  if (await isDiscordLiveDeliveryDisabledAsync()) {
    return { sent: false, via: "none", reason: "disabled" };
  }

  const product = options?.product ?? "terminal";
  const channelClass = options?.channelClass ?? "staff_ops";
  if (product !== "terminal") {
    return { sent: false, via: "none", reason: "robinhood_refuses_foreign_product" };
  }
  if (channelClass === "customer_dm") {
    return { sent: false, via: "none", reason: "robinhood_refuses_customer_dm_on_staff_channel" };
  }

  return dispatchTerminalStaffMessage(content, {
    product: "terminal",
    channelClass,
    channelId: options?.channelId,
    embed: options?.embed,
    components: options?.components,
  });
}

export function getStaffAuditChannelIdForDelivery(): string | null {
  return terminalStaffAuditChannelId();
}

export async function deliverStaffAuditToDiscordChannel(
  content: string,
  channelId?: string,
): Promise<{ sent: boolean; reason?: string }> {
  const result = await dispatchStaffAuditDiscordMessage(content, {
    product: "terminal",
    channelClass: "staff_ops",
    channelId,
  });
  return { sent: result.sent, reason: result.reason };
}
