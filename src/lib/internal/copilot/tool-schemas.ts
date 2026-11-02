import { ADMIN_COPILOT_TOOL_IDS, type AdminCopilotToolId } from "@/lib/internal/copilot/types";

export type AdminCopilotJsonSchema = {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
};

export type AdminCopilotToolSchema = {
  name: AdminCopilotToolId;
  description: string;
  parameters: AdminCopilotJsonSchema;
};

const qParam = {
  type: "string",
  description: "Redmont Market Access investor name, portfolio name, order symbol/reference, or crypto symbol.",
};
const limitParam = { type: "number", description: "Maximum results, from 1 to 5." };

export const ADMIN_COPILOT_TOOL_SCHEMAS: AdminCopilotToolSchema[] = [
  {
    name: "searchPeople",
    description: "Find Redmont Market Access investors by Discord name, Minecraft name, or user ID.",
    parameters: { type: "object", properties: { q: qParam, limit: limitParam }, required: ["q"], additionalProperties: false },
  },
  {
    name: "searchPortfolios",
    description: "Find Redmont Market Access personal portfolios by investor or portfolio name.",
    parameters: { type: "object", properties: { q: qParam, limit: limitParam }, required: ["q"], additionalProperties: false },
  },
  {
    name: "searchOrders",
    description: "Find Redmont Market Access stock or crypto orders by symbol, investor, portfolio, or order ID.",
    parameters: { type: "object", properties: { q: qParam, limit: limitParam }, required: ["q"], additionalProperties: false },
  },
  {
    name: "searchCryptoMarkets",
    description: "Find Redmont Market Access fictional crypto markets by symbol or name.",
    parameters: { type: "object", properties: { q: qParam, limit: limitParam }, required: ["q"], additionalProperties: false },
  },
  {
    name: "createSafeNavigationIntent",
    description: "Open one previously found Redmont Market Access investor, portfolio, order, or crypto market.",
    parameters: {
      type: "object",
      properties: {
        prefer: { type: "string", enum: ["user", "terminal_portfolio", "terminal_order", "terminal_crypto_market"] },
        entityId: { type: "string" },
      },
      required: ["prefer"],
      additionalProperties: false,
    },
  },
];

export function toolSchemasForSite(_siteKey: string): AdminCopilotToolSchema[] {
  return ADMIN_COPILOT_TOOL_SCHEMAS;
}

export function assertToolSchemasCoverAllowlist(): void {
  const named = new Set(ADMIN_COPILOT_TOOL_SCHEMAS.map((schema) => schema.name));
  for (const id of ADMIN_COPILOT_TOOL_IDS) {
    if (!named.has(id)) throw new Error(`Missing tool schema for ${id}`);
  }
}

export function toolProgressLabel(tool: string): string {
  switch (tool) {
    case "searchPeople": return "Searching investors…";
    case "searchPortfolios": return "Searching portfolios…";
    case "searchOrders": return "Searching orders…";
    case "searchCryptoMarkets": return "Searching crypto markets…";
    case "createSafeNavigationIntent": return "Preparing navigation…";
    default: return "Working…";
  }
}
