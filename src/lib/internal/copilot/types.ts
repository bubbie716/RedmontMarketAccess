/** Browser-safe types for the Redmont Market Access read-only operator copilot. */

export const ADMIN_COPILOT_TOOL_IDS = [
  "searchPeople",
  "searchPortfolios",
  "searchOrders",
  "searchCryptoMarkets",
  "createSafeNavigationIntent",
] as const;

export type AdminCopilotToolId = (typeof ADMIN_COPILOT_TOOL_IDS)[number];

export type AdminCopilotEntityType =
  | "user"
  | "terminal_portfolio"
  | "terminal_order"
  | "terminal_crypto_market"
  | "unknown";

export type AdminCopilotResultKind =
  | "found"
  | "ambiguous"
  | "not_found"
  | "denied"
  | "navigate"
  | "summary"
  | "unavailable"
  | "error"
  | "read_only_blocked";

export type AdminCopilotEntityMatch = {
  entityType: AdminCopilotEntityType;
  entityId: string;
  label: string;
  sublabel?: string;
  status?: string;
  updatedAt?: string;
  /** Canonical internal Redmont Market Access href, never an external URL. */
  href: string;
};

export type AdminCopilotNavigationIntent = {
  kind: "navigate";
  to: string;
  search: Record<string, string>;
  reason: string;
  entityType: string;
  entityId: string;
};

export type AdminCopilotUnavailableActionIntent = {
  kind: "unavailable_action";
  actionCategory: "financial_mutation" | "admin_mutation" | "unknown";
  summary: string;
};

export type AdminCopilotCommand = {
  text: string;
  /** Kept in the wire shape for compatibility; the service forces Redmont Market Access scope. */
  siteKey: string;
  scenario?: string;
  currentPath?: string;
  from?: string;
  conversationId?: string;
};

export type AdminCopilotToolProgress = { tool: string; label: string };

export type AdminCopilotResult = {
  kind: AdminCopilotResultKind;
  message: string;
  answer?: string;
  matches?: AdminCopilotEntityMatch[];
  navigation?: AdminCopilotNavigationIntent;
  unavailableAction?: AdminCopilotUnavailableActionIntent;
  toolUsed?: string[];
  toolProgress?: AdminCopilotToolProgress[];
  correlationId: string;
  source?: string;
  providerStatus?: "ai" | "unavailable" | "ui_lab" | "deterministic";
  latencyMs?: number;
};

export type AdminCopilotToolCall = {
  tool: AdminCopilotToolId;
  args: Record<string, unknown>;
  callId?: string;
};

export type AdminCopilotToolResult = {
  callId?: string;
  tool: AdminCopilotToolId;
  ok: boolean;
  content: string;
  matches?: AdminCopilotEntityMatch[];
  navigation?: AdminCopilotNavigationIntent | null;
  denied?: boolean;
  answer?: string;
};

export type AdminCopilotTurn = {
  role: "user" | "assistant" | "tool";
  text?: string;
  toolCall?: AdminCopilotToolCall;
  toolResult?: AdminCopilotToolResult;
};

export type AdminCopilotProviderName =
  | "openai"
  | "anthropic"
  | "deterministic"
  | "unavailable"
  | "ui_lab";

export type AdminCopilotProvider = {
  name: AdminCopilotProviderName;
  plan(command: AdminCopilotCommand): Promise<AdminCopilotToolCall[] | AdminCopilotResult>;
};

export type AdminCopilotAiRunner = {
  name: AdminCopilotProviderName;
  run(input: {
    command: AdminCopilotCommand;
    contextSummary?: string;
    executeTool: (call: AdminCopilotToolCall) => Promise<AdminCopilotToolResult>;
    signal?: AbortSignal;
  }): Promise<AdminCopilotResult>;
};

export const ADMIN_COPILOT_EXAMPLE_PROMPTS = [
  "Open FTLCEO’s investor profile.",
  "Show me FTLCEO’s portfolios.",
  "Find recent rejected orders.",
  "Open the VLT crypto market.",
] as const;

export type AdminCopilotUiLabScenario =
  | "exact_person_lookup"
  | "multiple_people"
  | "no_matching_person"
  | "follow_up_context"
  | "provider_unavailable"
  | "real_provider_unavailable"
  | "provider_timeout"
  | "provider_malformed_tool_call"
  | "unsafe_navigation"
  | "prompt_injection"
  | "mutation_rejected";

export const ADMIN_COPILOT_MAX_TOOL_RESULTS = 5;
export const ADMIN_COPILOT_MAX_TOOL_CALLS = 4;
export const ADMIN_COPILOT_PROVIDER_TIMEOUT_MS = 25_000;
export const ADMIN_COPILOT_TOOL_RESULT_CHARS = 1_200;
