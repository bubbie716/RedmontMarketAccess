/** Redmont Market Access-only, read-only tools for the internal operator copilot. */
import type { GlobalSearchResult, GlobalSearchResultType } from "@/lib/internal/ops-types";
import type {
  AdminCopilotEntityMatch,
  AdminCopilotEntityType,
  AdminCopilotNavigationIntent,
  AdminCopilotToolId,
  AdminCopilotToolResult,
} from "@/lib/internal/copilot/types";
import { ADMIN_COPILOT_MAX_TOOL_RESULTS } from "@/lib/internal/copilot/types";
import { sanitizeUntrustedRecordText } from "@/lib/internal/copilot/prompt-safety";
import { createSafeNavigationIntent } from "@/lib/internal/copilot/navigation-safety";
import { globalOpsSearch } from "@/server/ops-global-search.service";

export type AdminCopilotToolContext = {
  siteKey: string;
  from?: string;
  operatorUserId?: string;
  matches: AdminCopilotEntityMatch[];
};

export type AdminCopilotToolOutput = {
  matches?: AdminCopilotEntityMatch[];
  summary?: string;
  answer?: string;
  navigation?: AdminCopilotNavigationIntent | null;
  denied?: boolean;
};

const ENTITY_TYPES: Record<GlobalSearchResultType, AdminCopilotEntityType> = {
  user: "user",
  terminal_portfolio: "terminal_portfolio",
  terminal_order: "terminal_order",
  terminal_crypto_market: "terminal_crypto_market",
};

function toMatch(row: GlobalSearchResult): AdminCopilotEntityMatch {
  return {
    entityType: ENTITY_TYPES[row.type],
    entityId: row.id,
    label: sanitizeUntrustedRecordText(row.label, 120),
    sublabel: sanitizeUntrustedRecordText(row.sublabel, 180),
    status: row.status,
    updatedAt: row.date,
    href: row.href,
  };
}

function clampLimit(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n)
    ? Math.max(1, Math.min(ADMIN_COPILOT_MAX_TOOL_RESULTS, Math.floor(n)))
    : ADMIN_COPILOT_MAX_TOOL_RESULTS;
}

async function search(
  q: unknown,
  types: GlobalSearchResultType[],
  limitRaw: unknown,
): Promise<AdminCopilotEntityMatch[]> {
  const limit = clampLimit(limitRaw);
  const rows = await globalOpsSearch(String(q ?? "").trim(), Math.min(30, limit * 4));
  return rows.filter((row) => types.includes(row.type)).slice(0, limit).map(toMatch);
}

function serializeForModel(out: AdminCopilotToolOutput): string {
  return JSON.stringify({
    ok: !out.denied,
    denied: out.denied || undefined,
    answer: out.answer ? sanitizeUntrustedRecordText(out.answer, 100) : undefined,
    summary: out.summary ? sanitizeUntrustedRecordText(out.summary, 180) : undefined,
    matches: (out.matches ?? []).slice(0, ADMIN_COPILOT_MAX_TOOL_RESULTS).map((match) => ({
      type: match.entityType,
      id: match.entityId,
      label: match.label,
      sub: match.sublabel,
      status: match.status,
    })),
  });
}

async function findMatches(
  args: Record<string, unknown>,
  type: GlobalSearchResultType,
): Promise<AdminCopilotToolOutput> {
  return { matches: await search(args.q, [type], args.limit) };
}

export const AdminCopilotToolRegistry: Record<
  AdminCopilotToolId,
  (args: Record<string, unknown>, ctx: AdminCopilotToolContext) => Promise<AdminCopilotToolOutput>
> = {
  async searchPeople(args) {
    return findMatches(args, "user");
  },
  async searchPortfolios(args) {
    return findMatches(args, "terminal_portfolio");
  },
  async searchOrders(args) {
    return findMatches(args, "terminal_order");
  },
  async searchCryptoMarkets(args) {
    return findMatches(args, "terminal_crypto_market");
  },
  async createSafeNavigationIntent(args, ctx) {
    const preferred = typeof args.prefer === "string" ? args.prefer : undefined;
    const entityId = typeof args.entityId === "string" ? args.entityId : undefined;
    const pool = ctx.matches.filter((match) =>
      (!preferred || match.entityType === preferred) && (!entityId || match.entityId === entityId),
    );
    if (pool.length !== 1) return { matches: pool.slice(0, ADMIN_COPILOT_MAX_TOOL_RESULTS) };
    const target = pool[0]!;
    return {
      matches: [target],
      navigation: createSafeNavigationIntent({
        href: target.href,
        siteKey: "terminal",
        reason: `Open ${target.label}`,
        entityType: target.entityType,
        entityId: target.entityId,
        from: ctx.from,
      }),
    };
  },
};

export async function executeAllowlistedCopilotTool(
  tool: AdminCopilotToolId,
  args: Record<string, unknown>,
  ctx: AdminCopilotToolContext,
  callId?: string,
): Promise<AdminCopilotToolResult> {
  try {
    const output = await AdminCopilotToolRegistry[tool](args, ctx);
    return {
      callId,
      tool,
      ok: !output.denied,
      content: serializeForModel(output),
      matches: output.matches,
      navigation: output.navigation,
      denied: output.denied,
      answer: output.answer,
    };
  } catch {
    return { callId, tool, ok: false, content: JSON.stringify({ ok: false, error: "Lookup failed." }) };
  }
}

export function isAllowlistedCopilotTool(id: string): id is AdminCopilotToolId {
  return Object.hasOwn(AdminCopilotToolRegistry, id);
}
