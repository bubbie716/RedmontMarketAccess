/** Deterministic Redmont Market Access planner used only for UI Lab and provider fallback tests. */
import type {
  AdminCopilotCommand,
  AdminCopilotProvider,
  AdminCopilotResult,
  AdminCopilotToolCall,
} from "@/lib/internal/copilot/types";
import { extractSubjectFromCommand, commandWantsOpen, notFoundMessageForSubject } from "@/lib/internal/copilot/entity-resolution";

function newCorrelationId(): string {
  return `copilot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createDeterministicAdminCopilotProvider(): AdminCopilotProvider {
  return {
    name: "deterministic",
    async plan(command: AdminCopilotCommand): Promise<AdminCopilotToolCall[] | AdminCopilotResult> {
      const text = command.text.trim();
      if (!text) return { kind: "error", message: "Enter an investor, portfolio, order, or market to search.", correlationId: newCorrelationId() };

      const subject = extractSubjectFromCommand(text) ?? text.replace(/^(open|show|find|get)\s+/i, "").trim();
      const calls: AdminCopilotToolCall[] = [];
      if (/\b(crypto|coin|market|symbol)\b/i.test(text)) {
        calls.push({ tool: "searchCryptoMarkets", args: { q: subject } });
      } else if (/\b(order|trade|fill|execution)\b/i.test(text)) {
        calls.push({ tool: "searchOrders", args: { q: subject } });
      } else if (/\b(portfolio|holdings|positions)\b/i.test(text)) {
        calls.push({ tool: "searchPortfolios", args: { q: subject } });
      } else if (/\b(investor|person|user|customer)\b/i.test(text) || commandWantsOpen(text)) {
        calls.push({ tool: "searchPeople", args: { q: subject } });
      } else {
        calls.push(
          { tool: "searchPeople", args: { q: subject } },
          { tool: "searchPortfolios", args: { q: subject } },
          { tool: "searchOrders", args: { q: subject } },
          { tool: "searchCryptoMarkets", args: { q: subject } },
        );
      }

      if (commandWantsOpen(text)) {
        const selected = calls[0]?.tool === "searchPeople"
          ? "user"
          : calls[0]?.tool === "searchPortfolios"
            ? "terminal_portfolio"
            : calls[0]?.tool === "searchOrders"
              ? "terminal_order"
              : "terminal_crypto_market";
        calls.push({ tool: "createSafeNavigationIntent", args: { prefer: selected } });
      }
      return calls;
    },
  };
}

export function createUnavailableAdminCopilotProvider(message?: string): AdminCopilotProvider {
  return {
    name: "unavailable",
    async plan(): Promise<AdminCopilotResult> {
      return {
        kind: "unavailable",
        message: message ?? "Redmont Market Access Copilot is unavailable. No AI provider is configured for this environment.",
        correlationId: newCorrelationId(),
        source: "unavailable",
      };
    },
  };
}
