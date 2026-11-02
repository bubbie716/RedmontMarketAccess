import type { DiscordBrandProfile } from "@/lib/discord/discord-event-registry";
import { DISCORD_BRANDS, resolveDiscordBrandForEvent } from "@/lib/discord/discord-event-registry";

export function brandFooterForEvent(eventType?: string | null): string {
  return resolveDiscordBrandForEvent(eventType).footer;
}

export function brandLinkLabelForEvent(eventType?: string | null, override?: string): string {
  if (override?.trim()) return override.trim().slice(0, 80);
  return resolveDiscordBrandForEvent(eventType).linkLabelDefault;
}

export function brandProfileForProductLabel(productLabel: string): DiscordBrandProfile {
  switch (productLabel) {
    case "Redmont Market Access":
      return DISCORD_BRANDS.terminal;
    default:
      return DISCORD_BRANDS.terminal;
  }
}

/** Regression helper: every active event must retain Redmont Market Access branding. */
export function assertRobinhoodBrand(eventType: string): void {
  const brand = resolveDiscordBrandForEvent(eventType);
  if (brand.footer !== "Redmont Market Access · Redmont") {
    throw new Error(`Event ${eventType} is not using Redmont Market Access branding`);
  }
}
