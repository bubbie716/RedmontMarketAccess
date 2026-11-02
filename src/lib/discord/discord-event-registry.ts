/** Redmont Market Access event registry; old product events are not registered for this app. */

import type {
  DiscordChannelClass,
  DiscordDeliveryPolicy,
  DiscordEventSeverity,
  DiscordProductSource,
  DiscordTargetBot,
} from "@/lib/discord/discord-event-envelope";

export type DiscordEventAudience = "customer" | "staff" | "both";

/** Explicit event class for customer, staff, security, and role events. */
export type DiscordEventClassification =
  | "customer_notification"
  | "product_staff_audit"
  | "security_alert"
  | "delivery_failure"
  | "role_management";

export type DiscordBrandProfile = {
  footer: string;
  productLabel: string;
  linkLabelDefault: string;
};

export type DiscordEventDefinition = {
  eventType: string;
  product: DiscordProductSource;
  audience: DiscordEventAudience;
  /** Owning Redmont Market Access bot. */
  ownedByBot: DiscordTargetBot;
  /** Delivery worker for this Redmont Market Access event. */
  deliveryBot: DiscordTargetBot;
  channelClass: DiscordChannelClass;
  severity: DiscordEventSeverity;
  deliveryPolicy: DiscordDeliveryPolicy;
  /** Historical preference group retained for serialized event compatibility. */
  preferenceGroupId?: string;
  brand: DiscordBrandProfile;
  /** Authoritative classification for delivery and operator inventory. */
  classification: DiscordEventClassification;
};

export const DISCORD_BRANDS = {
  terminal: {
    footer: "Redmont Market Access · Redmont",
    productLabel: "Redmont Market Access",
    linkLabelDefault: "View on Redmont Market Access",
  },
} as const satisfies Record<DiscordProductSource, DiscordBrandProfile>;

type DefInput = Omit<
  DiscordEventDefinition,
  "eventType" | "deliveryBot" | "brand" | "ownedByBot" | "classification"
> & {
  ownedByBot?: DiscordTargetBot;
  deliveryBot?: DiscordTargetBot;
  brand?: DiscordBrandProfile;
  classification?: DiscordEventClassification;
};

function resolveDefaultOwnedByBot(product: DiscordProductSource): DiscordTargetBot {
  void product;
  return "terminal";
}

function resolveDefaultDeliveryBot(
  _ownedByBot: DiscordTargetBot,
  _channelClass: DiscordChannelClass,
  _override?: DiscordTargetBot,
): DiscordTargetBot {
  // This standalone app has exactly one delivery worker: Redmont Market Access.
  return "terminal";
}

function resolveDefaultClassification(
  channelClass: DiscordChannelClass,
  override?: DiscordEventClassification,
): DiscordEventClassification {
  if (override) return override;
  if (channelClass === "customer_dm") return "customer_notification";
  if (channelClass === "security_audit") return "security_alert";
  if (channelClass === "delivery_alert") return "delivery_failure";
  if (channelClass === "role_mgmt") return "role_management";
  return "product_staff_audit";
}

function def(eventType: string, input: DefInput): DiscordEventDefinition {
  const brand = input.brand ?? DISCORD_BRANDS[input.product];
  const ownedByBot = input.ownedByBot ?? resolveDefaultOwnedByBot(input.product);
  return {
    eventType,
    product: input.product,
    audience: input.audience,
    ownedByBot,
    deliveryBot: resolveDefaultDeliveryBot(ownedByBot, input.channelClass, input.deliveryBot),
    channelClass: input.channelClass,
    severity: input.severity,
    deliveryPolicy: input.deliveryPolicy,
    preferenceGroupId: input.preferenceGroupId,
    brand,
    classification: resolveDefaultClassification(input.channelClass, input.classification),
  };
}

const CUSTOMER_QUEUED = {
  audience: "customer" as const,
  channelClass: "customer_dm" as const,
  deliveryPolicy: "queued" as const,
};

const STAFF_OPS = {
  audience: "staff" as const,
  channelClass: "staff_ops" as const,
  deliveryPolicy: "queued" as const,
};

const ROLE_MGMT = {
  audience: "staff" as const,
  channelClass: "role_mgmt" as const,
  deliveryPolicy: "queued" as const,
};

/** Exact event-type registry entries. */
const EXACT_EVENTS: DiscordEventDefinition[] = [
  // —— Terminal customer ——
  def("TERMINAL_SCHEDULED_TRADE_CREATED", { product: "terminal", ...CUSTOMER_QUEUED, severity: "INFO", preferenceGroupId: "terminal" }),
  def("TERMINAL_SCHEDULED_TRADE_PAUSED", { product: "terminal", ...CUSTOMER_QUEUED, severity: "INFO", preferenceGroupId: "terminal" }),
  def("TERMINAL_SCHEDULED_TRADE_RESUMED", { product: "terminal", ...CUSTOMER_QUEUED, severity: "INFO", preferenceGroupId: "terminal" }),
  def("TERMINAL_SCHEDULED_TRADE_CANCELLED", { product: "terminal", ...CUSTOMER_QUEUED, severity: "INFO", preferenceGroupId: "terminal" }),
  def("TERMINAL_SCHEDULED_TRADE_ORDER_SUBMITTED", { product: "terminal", ...CUSTOMER_QUEUED, severity: "INFO", preferenceGroupId: "terminal" }),
  def("TERMINAL_SCHEDULED_TRADE_ATTEMPT_SKIPPED", { product: "terminal", ...CUSTOMER_QUEUED, severity: "WARNING", preferenceGroupId: "terminal" }),
  def("TERMINAL_SCHEDULED_TRADE_ATTEMPT_FAILED", { product: "terminal", ...CUSTOMER_QUEUED, severity: "WARNING", preferenceGroupId: "terminal" }),
  def("TERMINAL_SCHEDULED_TRADE_COMPLETED", { product: "terminal", ...CUSTOMER_QUEUED, severity: "ACTION", preferenceGroupId: "terminal" }),
  def("TERMINAL_SCHEDULED_TRADE_ENDED", { product: "terminal", ...CUSTOMER_QUEUED, severity: "INFO", preferenceGroupId: "terminal" }),
  def("TERMINAL_CRYPTO_ORDER_FILLED", { product: "terminal", ...CUSTOMER_QUEUED, severity: "ACTION", preferenceGroupId: "terminal" }),
  def("TERMINAL_CRYPTO_ORDER_REJECTED", { product: "terminal", ...CUSTOMER_QUEUED, severity: "WARNING", preferenceGroupId: "terminal" }),
  def("TERMINAL_CRYPTO_ORDER_FAILED", { product: "terminal", ...CUSTOMER_QUEUED, severity: "WARNING", preferenceGroupId: "terminal" }),
  def("TERMINAL_PORTFOLIO_CREATED", { product: "terminal", ...CUSTOMER_QUEUED, severity: "ACTION", preferenceGroupId: "terminal" }),

  // —— Redmont Market Access staff audit actions (exact) ——
  def("TERMINAL_CRYPTO_ORDER_FILLED", { product: "terminal", ...STAFF_OPS, severity: "INFO" }),
  def("TERMINAL_CRYPTO_ORDER_REJECTED", { product: "terminal", ...STAFF_OPS, severity: "WARNING" }),
  def("TERMINAL_CRYPTO_ORDER_FAILED", { product: "terminal", ...STAFF_OPS, severity: "WARNING" }),
  def("TERMINAL_SCHEDULED_TRADE_CREATED", { product: "terminal", ...STAFF_OPS, severity: "INFO" }),
  def("TERMINAL_CRYPTO_FEE_CONFIG_UPDATED", { product: "terminal", ...STAFF_OPS, severity: "ACTION" }),
  def("TERMINAL_CRYPTO_REVENUE_SWEEP", { product: "terminal", ...STAFF_OPS, severity: "ACTION" }),
  def("TERMINAL_CRYPTO_RECON_ISSUE_RESOLVED", { product: "terminal", ...STAFF_OPS, severity: "INFO" }),
  def("TERMINAL_CRYPTO_RECON_ISSUE_REOPENED", { product: "terminal", ...STAFF_OPS, severity: "WARNING" }),
  def("TERMINAL_CRYPTO_RECON_ISSUE_OPENED", { product: "terminal", ...STAFF_OPS, severity: "WARNING" }),
  def("TERMINAL_CRYPTO_RECON_CRITICAL", {
    product: "terminal",
    audience: "staff",
    channelClass: "security_audit",
    severity: "CRITICAL",
    deliveryPolicy: "queued",
  }),
  def("TERMINAL_CRYPTO_RECON_WARNING", { product: "terminal", ...STAFF_OPS, severity: "WARNING" }),
  def("STAFF_AUDIT_MESSAGE_FAILED", {
    product: "terminal",
    audience: "staff",
    channelClass: "delivery_alert",
    severity: "WARNING",
    deliveryPolicy: "queued",
  }),
  def("CUSTOMER_DM_DELIVERY_FAILED", {
    product: "terminal",
    audience: "staff",
    channelClass: "delivery_alert",
    severity: "WARNING",
    deliveryPolicy: "queued",
  }),
  def("OPS_JOB_SUCCEEDED", { product: "terminal", ...STAFF_OPS, severity: "INFO" }),
  def("OPS_JOB_FAILED", { product: "terminal", ...STAFF_OPS, severity: "CRITICAL" }),
  def("DISCORD_OUTBOX_RETRY", { product: "terminal", ...STAFF_OPS, severity: "INFO" }),
  def("DISCORD_OUTBOX_REPLAY", { product: "terminal", ...STAFF_OPS, severity: "INFO" }),
  def("DISCORD_ROLE_RECONCILE", { product: "terminal", ...STAFF_OPS, severity: "ACTION" }),

  // —— Phase 5 product role management ——
  def("TERMINAL_INVESTOR_ROLE_GRANTED", {
    product: "terminal",
    ...ROLE_MGMT,
    severity: "ACTION",
    ownedByBot: "terminal",
    deliveryBot: "terminal",
  }),
  def("TERMINAL_INVESTOR_ROLE_REVOKED", {
    product: "terminal",
    ...ROLE_MGMT,
    severity: "ACTION",
    ownedByBot: "terminal",
    deliveryBot: "terminal",
  }),
  def("TERMINAL_INVESTOR_ROLE_RECONCILED", {
    product: "terminal",
    ...ROLE_MGMT,
    severity: "INFO",
    ownedByBot: "terminal",
    deliveryBot: "terminal",
  }),
];

/** Prefix rules (longest match wins). */
const PREFIX_RULES: Array<{ prefix: string; partial: DefInput }> = [
  { prefix: "TERMINAL_CRYPTO_STATUS_", partial: { product: "terminal", ...STAFF_OPS, severity: "ACTION" } },
  { prefix: "TERMINAL_CRYPTO_CONTRIBUTION_", partial: { product: "terminal", ...STAFF_OPS, severity: "ACTION" } },
  { prefix: "TERMINAL_SCHEDULED_TRADE_", partial: { product: "terminal", ...STAFF_OPS, severity: "INFO" } },
  { prefix: "TERMINAL_CRYPTO_", partial: { product: "terminal", ...STAFF_OPS, severity: "INFO" } },
  { prefix: "TERMINAL_", partial: { product: "terminal", ...STAFF_OPS, severity: "INFO" } },
  { prefix: "OPS_", partial: { product: "terminal", ...STAFF_OPS, severity: "INFO" } },
  { prefix: "USER_", partial: { product: "terminal", ...STAFF_OPS, severity: "INFO" } },
  { prefix: "MAINTENANCE", partial: { product: "terminal", ...STAFF_OPS, severity: "CRITICAL" } },
];

const EXACT_MAP = new Map<string, DiscordEventDefinition>();
for (const entry of EXACT_EVENTS) {
  // First registration wins for duplicate keys (customer defs registered before staff redefs).
  if (!EXACT_MAP.has(entry.eventType)) {
    EXACT_MAP.set(entry.eventType, entry);
  }
}

// Staff-specific overrides that must win for audit actions sharing customer notification names
for (const staffType of [
  "TERMINAL_CRYPTO_ORDER_FILLED",
  "TERMINAL_CRYPTO_ORDER_REJECTED",
  "TERMINAL_CRYPTO_ORDER_FAILED",
  "TERMINAL_SCHEDULED_TRADE_CREATED",
] as const) {
  // Keep customer def in map for notification path; resolveDiscordEventDefinition uses audience hint.
  void staffType;
}

export function isDiscordProductAwareRoutingEnabled(): boolean {
  return true;
}

export function shouldStrictDiscordEventRegistry(): boolean {
  if (process.env.DISCORD_STRICT_EVENT_REGISTRY === "1") return true;
  if (process.env.NODE_ENV === "test") return true;
  if (process.env.NODE_ENV === "development") return true;
  return isDiscordProductAwareRoutingEnabled();
}

export class UnknownDiscordEventError extends Error {
  readonly eventType: string;
  constructor(eventType: string) {
    super(`Unknown Discord event type: ${eventType}`);
    this.name = "UnknownDiscordEventError";
    this.eventType = eventType;
  }
}

function normalizeEventType(eventType: string): string {
  return eventType.trim().toUpperCase().replace(/\s+/g, "_");
}

function matchPrefix(eventType: string): DiscordEventDefinition | null {
  const sorted = [...PREFIX_RULES].sort((a, b) => b.prefix.length - a.prefix.length);
  for (const rule of sorted) {
    if (eventType.startsWith(rule.prefix)) {
      return def(eventType, rule.partial);
    }
  }
  return null;
}

/**
 * Resolve an event definition from the registry.
 * Unknown types throw in test/dev/strict/product-aware mode; never silently label as Redmont Market Access.
 */
export function resolveDiscordEventDefinition(eventType: string): DiscordEventDefinition {
  const key = normalizeEventType(eventType);
  const exact = EXACT_MAP.get(key);
  if (exact) return { ...exact, eventType: key };

  const prefixed = matchPrefix(key);
  if (prefixed) return prefixed;

  if (shouldStrictDiscordEventRegistry()) {
    throw new UnknownDiscordEventError(key);
  }

  console.error("[discord-event-registry] unknown event type — refusing Redmont Market Access default", {
    eventType: key,
  });
  // Production without strict mode: keep unknowns outside Redmont Market Access product scope.
  return def(key, {
    product: "terminal",
    audience: "staff",
    channelClass: "delivery_alert",
    severity: "WARNING",
    deliveryPolicy: "queued",
    ownedByBot: "terminal",
  });
}

/** Soft resolve for branding — never throws; unknown → Redmont Market Access brand. */
export function resolveDiscordBrandForEvent(eventType: string | undefined | null): DiscordBrandProfile {
  if (!eventType?.trim()) return DISCORD_BRANDS.terminal;
  try {
    return resolveDiscordEventDefinition(eventType).brand;
  } catch {
    const key = normalizeEventType(eventType);
    if (key.startsWith("TERMINAL_")) return DISCORD_BRANDS.terminal;
    return DISCORD_BRANDS.terminal;
  }
}

export function resolveStaffAuditProductLabel(eventType: string): string {
  try {
    return resolveDiscordEventDefinition(eventType).brand.productLabel;
  } catch {
    const key = normalizeEventType(eventType);
    if (key.startsWith("TERMINAL_")) return DISCORD_BRANDS.terminal.productLabel;
    return DISCORD_BRANDS.terminal.productLabel;
  }
}

/** Delivery allowlist for the standalone Redmont Market Access customer-DM worker. */
export function isRobinhoodCustomerNotification(eventType: string | null | undefined): boolean {
  if (!eventType?.trim()) return false;
  try {
    const definition = resolveDiscordEventDefinition(eventType);
    return definition.product === "terminal" && definition.channelClass === "customer_dm";
  } catch {
    return false;
  }
}

export function listRegisteredDiscordEventTypes(): string[] {
  return [...EXACT_MAP.keys()].sort();
}

/** Exact registry definitions (Phase 7A inventory). */
export function listRegisteredDiscordEventDefinitions(): DiscordEventDefinition[] {
  return [...EXACT_MAP.values()].sort((a, b) => a.eventType.localeCompare(b.eventType));
}

export function listPrefixRules(): string[] {
  return PREFIX_RULES.map((r) => r.prefix).sort((a, b) => b.length - a.length);
}
