export type StaffAuditSeverity = "INFO" | "ACTION" | "WARNING" | "CRITICAL";

export type StaffAuditSource = "website" | "discord_bot" | "cron" | "system";

export type StaffAuditProduct = "Redmont Market Access";

export type SendStaffAuditMessageInput = {
  product: StaffAuditProduct;
  action: string;
  /** Raw audit action / event type for registry channel routing. */
  eventType?: string;
  actorName?: string;
  actorUserId?: string;
  actorDiscordId?: string;
  details?: string | string[];
  internalUrl?: string;
  severity?: StaffAuditSeverity;
  requiresAction?: boolean;
  source?: StaffAuditSource;
  dedupeKey?: string;
};

export type RobinhoodStaffAuditContext = {
  source?: StaffAuditSource;
};
