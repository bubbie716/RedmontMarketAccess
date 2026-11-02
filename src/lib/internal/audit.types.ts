import type { AuditEntityType } from "@prisma/client";

export type AuditLogRow = {
  id: string;
  actorUserId: string | null;
  actorDiscordId: string | null;
  actorUsername: string;
  targetUserId: string | null;
  targetUsername: string | null;
  action: string;
  entityType: AuditEntityType;
  entityId: string | null;
  description: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
};

export type AuditLogViewMode = "meaningful" | "all";

export type AuditLogFilters = {
  q?: string;
  action?: string;
  entityType?: AuditEntityType;
  entityId?: string;
  actorUserId?: string;
  /** Actor Discord username contains (default filter). */
  actor?: string;
  targetUserId?: string;
  from?: string;
  to?: string;
  /** Coarse event category (money, lending, cards, …). */
  category?: string;
  /** Default meaningful hides passive recommendation-view noise. */
  view?: AuditLogViewMode;
  offset?: number;
  limit?: number;
  site?: string;
};

export type AuditLogPage = {
  rows: AuditLogRow[];
  offset: number;
  limit: number;
  hasMore: boolean;
};

export type WriteAuditLogInput = {
  actorUserId?: string;
  actorDiscordId?: string;
  action: string;
  entityType: AuditEntityType;
  description: string;
  entityId?: string;
  targetUserId?: string;
  metadata?: Record<string, unknown>;
};
