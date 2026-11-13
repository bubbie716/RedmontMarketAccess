import type { TerminalPortfolioSummary } from "@/lib/terminal/types";

/** Portfolio row for the security-page order-ticket picker. */
export type SecurityPortfolioOption = TerminalPortfolioSummary & {
  buyingPower: number;
  /** Shares of the viewed security held in this portfolio (0 if none). */
  holdingQuantity: number;
};

export function formatPortfolioOwnerLine(portfolio: Pick<TerminalPortfolioSummary, "ownerType" | "ownerLabel">): string {
  return portfolio.ownerType === "business" ? portfolio.ownerLabel : "Personal";
}

export function formatPortfolioTicketLabel(
  portfolio: Pick<TerminalPortfolioSummary, "name" | "ownerType" | "ownerLabel"> | null | undefined,
  opts?: { compact?: boolean },
): string | null {
  if (!portfolio) return null;
  if (opts?.compact) return portfolio.name;
  return `${portfolio.name} · ${formatPortfolioOwnerLine(portfolio)}`;
}

export function terminalAccountSecurityPortfolios(portfolios: SecurityPortfolioOption[]) {
  return portfolios;
}

export function tradeBlockReason(portfolio: SecurityPortfolioOption): string | null {
  if (!portfolio.capabilities.canView) return "You cannot view this portfolio";
  if (!portfolio.capabilities.canTrade) return "View only — trading not permitted";
  if (portfolio.status !== "active") return "Portfolio is not active";
  return null;
}
