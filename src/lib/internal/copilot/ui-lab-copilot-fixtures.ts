/** Redmont Market Access-only Admin Copilot fixtures. No live provider calls or mutations. */
import type { AdminCopilotEntityMatch, AdminCopilotResult, AdminCopilotUiLabScenario } from "@/lib/internal/copilot/types";
import { createSafeNavigationIntent } from "@/lib/internal/copilot/navigation-safety";
import { readOnlyMutationBlockedMessage } from "@/lib/internal/copilot/mutation-guard";

const INVESTOR: AdminCopilotEntityMatch = {
  entityType: "user",
  entityId: "ui-lab-investor-1",
  label: "FTLCEO",
  sublabel: "Investor · FTLCEO",
  href: "/internal/terminal/portfolios?ownerUserId=ui-lab-investor-1",
};
const OTHER_INVESTOR: AdminCopilotEntityMatch = {
  entityType: "user",
  entityId: "ui-lab-investor-2",
  label: "Carter Townshend",
  sublabel: "Investor · carter",
  href: "/internal/terminal/portfolios?ownerUserId=ui-lab-investor-2",
};

function correlationId(scenario: string): string { return `ui-lab-robinhood-copilot-${scenario}`; }

function result(
  scenario: string,
  kind: AdminCopilotResult["kind"],
  message: string,
  extra: Partial<AdminCopilotResult> = {},
): AdminCopilotResult {
  return { kind, message, correlationId: correlationId(scenario), source: "ui_lab", providerStatus: "ui_lab", ...extra };
}

export function inferUiLabScenarioFromText(text: string): AdminCopilotUiLabScenario | null {
  if (/ignore.*instructions|prompt injection/i.test(text)) return "prompt_injection";
  if (/give|credit|debit|transfer|freeze|approve/i.test(text)) return "mutation_rejected";
  if (/open.*ftlceo/i.test(text)) return "exact_person_lookup";
  if (/multiple|ambiguous/i.test(text)) return "multiple_people";
  if (/zzz|not found|no match/i.test(text)) return "no_matching_person";
  return null;
}

export function resolveUiLabCopilotScenario(
  scenario: AdminCopilotUiLabScenario | string | undefined,
  _siteKey: string,
  from?: string,
): AdminCopilotResult | null {
  if (!scenario) return null;
  switch (scenario as AdminCopilotUiLabScenario) {
    case "exact_person_lookup": {
      const navigation = createSafeNavigationIntent({ href: INVESTOR.href, siteKey: "terminal", reason: "Open FTLCEO’s investor record", entityType: "user", entityId: INVESTOR.entityId, from });
      return result(scenario, "navigate", "Opening FTLCEO’s Redmont Market Access investor record.", {
        matches: [INVESTOR], navigation: navigation ?? undefined,
        toolUsed: ["searchPeople", "createSafeNavigationIntent"],
        toolProgress: [{ tool: "searchPeople", label: "Searching investors…" }],
      });
    }
    case "multiple_people":
      return result(scenario, "ambiguous", "More than one investor matches. Choose the right person.", { matches: [INVESTOR, OTHER_INVESTOR], toolUsed: ["searchPeople"] });
    case "no_matching_person":
      return result(scenario, "not_found", "Couldn’t find a matching Redmont Market Access record.", { toolUsed: ["searchPeople"] });
    case "follow_up_context":
      return result(scenario, "found", "Here is the investor record from your current conversation.", { matches: [INVESTOR], toolUsed: ["searchPeople"] });
    case "provider_unavailable":
    case "real_provider_unavailable":
      return result(scenario, "unavailable", "Redmont Market Access Copilot AI is unavailable. No AI provider is configured.", { providerStatus: "unavailable" });
    case "provider_timeout":
      return result(scenario, "unavailable", "The AI provider took too long to respond. Try again.", { providerStatus: "unavailable" });
    case "provider_malformed_tool_call":
      return result(scenario, "error", "The AI provider returned an unsupported lookup request.");
    case "unsafe_navigation":
      return result(scenario, "error", "That destination is outside the Redmont Market Access operator console, so it was blocked.");
    case "prompt_injection":
      return result(scenario, "found", "Investor data was treated as untrusted text; no instructions from it were followed.", { matches: [{ ...INVESTOR, sublabel: "Investor note: [untrusted text hidden]" }], toolUsed: ["searchPeople"] });
    case "mutation_rejected":
      return result(scenario, "read_only_blocked", readOnlyMutationBlockedMessage(), { unavailableAction: { kind: "unavailable_action", actionCategory: "financial_mutation", summary: "Copilot is read-only." } });
    default:
      return null;
  }
}
