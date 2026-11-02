import { brandFooterForEvent, brandLinkLabelForEvent } from "@/lib/discord/discord-branding";
import {
  ROBINHOOD_NOTIFICATION_COLORS,
  notificationColorForTitle,
} from "@/lib/discord/notification-presentation";
import {
  buildProductPremiumNotification,
  isDiscordProductPremiumEmbedsEnabled,
  productPremiumToDmPayload,
} from "@/lib/discord/discord-product-notification-templates";

/** Default local URL; deployments should set ROBINHOOD_WEB_BASE_URL explicitly. */
export const DEFAULT_ROBINHOOD_WEB_BASE_URL = "http://localhost:3000";

export type NotificationDmPayload = {
  embed: Record<string, unknown>;
  components: Record<string, unknown>[];
  /** Used by the send boundary to reject notifications owned by another product. */
  eventType?: string;
  /** Present when Phase 7B premium path built the payload. */
  plainTextFallback?: string;
};

export function resolveRobinhoodWebBaseUrl(): string {
  const configured = process.env.ROBINHOOD_WEB_BASE_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  const vercelHost = process.env.VERCEL_URL?.trim();
  if (vercelHost) return `https://${vercelHost.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
  return DEFAULT_ROBINHOOD_WEB_BASE_URL;
}

export function resolvePublicLinkUrl(linkUrl?: string | null): string | undefined {
  const trimmed = linkUrl?.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed;

  const path = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${resolveRobinhoodWebBaseUrl()}${path}`;
}

export function buildNotificationDmPayload(input: {
  title: string;
  body: string;
  linkUrl?: string | null;
  linkLabel?: string;
  embedImageUrl?: string | null;
  /** Notification / event type for product-aware branding. */
  eventType?: string | null;
  metadata?: Record<string, unknown> | null;
  correlationId?: string | null;
}): NotificationDmPayload {
  // Use the Redmont Market Access customer notification embed when enabled.
  if (isDiscordProductPremiumEmbedsEnabled() && input.eventType?.trim()) {
    const premium = buildProductPremiumNotification({
      eventType: input.eventType,
      audience: "customer",
      title: input.title,
      body: input.body,
      linkUrl: input.linkUrl,
      linkLabel: input.linkLabel,
      embedImageUrl: input.embedImageUrl,
      metadata: input.metadata,
      correlationId: input.correlationId,
    });
    if (premium) {
      return {
        ...productPremiumToDmPayload(premium),
        plainTextFallback: premium.plainText,
        eventType: input.eventType.trim(),
      };
    }
  }

  const absoluteLink = resolvePublicLinkUrl(input.linkUrl);
  const description = input.body.slice(0, 4096);
  const imageUrl = input.embedImageUrl?.trim();
  const footer = brandFooterForEvent(input.eventType);

  const embed: Record<string, unknown> = {
    title: input.title.slice(0, 256),
    description,
    color: notificationColorForTitle(input.title),
    footer: { text: footer },
  };
  if (absoluteLink) {
    embed.url = absoluteLink;
  }
  if (imageUrl && (imageUrl.startsWith("http://") || imageUrl.startsWith("https://"))) {
    embed.image = { url: imageUrl };
  }

  const components: Record<string, unknown>[] = [];
  if (absoluteLink) {
    components.push({
      type: 1,
      components: [
        {
          type: 2,
          style: 5,
          label: brandLinkLabelForEvent(input.eventType, input.linkLabel),
          url: absoluteLink,
        },
      ],
    });
  }

  return { embed, components, eventType: input.eventType?.trim() || undefined };
}

export function buildDealRoomOpenedDmPayload(input: {
  title: string;
  body: string;
  discordChannelUrl: string;
  websiteLinkUrl: string;
  websiteLinkLabel?: string;
}): NotificationDmPayload {
  const websiteUrl = resolvePublicLinkUrl(input.websiteLinkUrl);
  const description = input.body.slice(0, 4096);

  const embed: Record<string, unknown> = {
    title: input.title.slice(0, 256),
    description,
    url: input.discordChannelUrl,
    color: ROBINHOOD_NOTIFICATION_COLORS.brand,
    footer: { text: brandFooterForEvent("DEAL_ROOM_CREATED") },
  };

  const buttons: Record<string, unknown>[] = [
    {
      type: 2,
      style: 5,
      label: "Open channel",
      url: input.discordChannelUrl,
    },
  ];

  if (websiteUrl) {
    buttons.push({
      type: 2,
      style: 5,
      label: (input.websiteLinkLabel?.trim() || "Open Redmont Market Access").slice(0, 80),
      url: websiteUrl,
    });
  }

  return {
    embed,
    components: buttons.length > 0 ? [{ type: 1, components: buttons }] : [],
    eventType: "DEAL_ROOM_CREATED",
  };
}
