/**
 * Redmont Market Access-only Discord event envelope. The app has one product delivery
 * worker; operator events share that same Redmont Market Access-owned outbox.
 */

import { resolveDiscordEventDefinition } from "@/lib/discord/discord-event-registry";

export type DiscordProductSource = "terminal";

export type DiscordTargetBot = "terminal";

export type DiscordChannelClass =
  | "customer_dm"
  | "staff_ops"
  | "security_audit"
  | "delivery_alert"
  | "role_mgmt";

export type DiscordEventSeverity = "INFO" | "ACTION" | "WARNING" | "CRITICAL";

export type DiscordDeliveryPolicy = "immediate" | "queued" | "best_effort";

export type DiscordEventActor = {
  userId?: string;
  label?: string;
};

export type DiscordEventSubject = {
  entityType?: string;
  entityId?: string;
  userId?: string;
};

/** Safe fields only — never tokens, secrets, or full internal notes. */
export type DiscordCustomerDmDisplayPayload = {
  kind: "customer_dm";
  userId: string;
  title: string;
  body: string;
  linkUrl?: string;
  linkLabel?: string;
  embedImageUrl?: string | null;
  notificationId?: string;
  eventType?: string;
  /** Optional Phase 7B premium embed — existing rows without these remain valid. */
  embed?: Record<string, unknown>;
  components?: Record<string, unknown>[];
};

export type DiscordStaffAuditDisplayPayload = {
  kind: "staff_audit";
  content: string;
  product?: string;
  action?: string;
  /** Optional premium embed (API-shaped). Plain content remains the fallback. */
  embed?: Record<string, unknown>;
  components?: Record<string, unknown>[];
};

export type DiscordRoleMgmtDisplayPayload = {
  kind: "role_mgmt";
  action: "grant" | "revoke" | "reconcile";
  productRole: "terminal_investor";
  discordUserId: string;
  roleId: string;
  userId?: string;
  reason?: string;
  expectedHasRole?: boolean;
};

export type DiscordSafeDisplayPayload =
  | DiscordCustomerDmDisplayPayload
  | DiscordStaffAuditDisplayPayload
  | DiscordRoleMgmtDisplayPayload;

export type DiscordInternalRef = {
  entityType?: string;
  entityId?: string;
  notificationId?: string;
  auditAction?: string;
};

export type DiscordEventEnvelope = {
  eventId: string;
  idempotencyKey: string;
  product: DiscordProductSource;
  eventType: string;
  actor?: DiscordEventActor;
  subject?: DiscordEventSubject;
  severity?: DiscordEventSeverity;
  occurredAt: string;
  correlationId?: string;
  displayPayload: DiscordSafeDisplayPayload;
  internalRef?: DiscordInternalRef;
  targetBot: DiscordTargetBot;
  channelClass: DiscordChannelClass;
  deliveryPolicy: DiscordDeliveryPolicy;
};

/**
 * Resolve the only product this standalone app can deliver for.
 * The registry owns strict unknown-event behavior; no legacy product routing remains.
 */
export function resolveDiscordProductSource(eventType: string): DiscordProductSource {
  return resolveDiscordEventDefinition(eventType).product;
}

/** RMA Discord delivery is enabled by default; the platform kill switch can silence live sends. */
export function isDiscordTerminalDeliveryEnabled(): boolean {
  return true;
}

export type ResolveOutboxTargetBotInput = {
  product: DiscordProductSource;
  channelClass: DiscordChannelClass;
  eventType?: string;
  /** Retained for call-site compatibility; the standalone app has one worker. */
  explicitTerminalBot?: boolean;
};

/** Every Redmont Market Access outbox row is delivered by the single Redmont Market Access bot. */
export function resolveOutboxTargetBot(input: ResolveOutboxTargetBotInput): DiscordTargetBot {
  void input;
  return "terminal";
}

export function staffAuditProductToSource(
  _product: string,
): DiscordProductSource {
  return "terminal";
}

export function buildCustomerDmIdempotencyKey(input: {
  userId: string;
  type: string;
  notificationId: string;
}): string {
  return `customer-dm:${input.userId}:${input.type}:${input.notificationId}`;
}

export function buildStaffAuditIdempotencyKey(dedupeKey: string | undefined, fallback: string): string {
  const key = dedupeKey?.trim();
  if (key) return key.startsWith("staff-audit:") ? key : `staff-audit:${key}`;
  return `staff-audit:${fallback}`;
}

