/** Plain-language titles for Redmont Market Access operator and account activity events. */

const KNOWN_TITLES: Record<string, string> = {
  ACCOUNT_CREATED: "Account created",
  STAFF_AUDIT_MESSAGE_FAILED: "Staff alert delivery failed",
  TERMINAL_CRYPTO_STATUS_ACTIVE: "Crypto market activated",
  TERMINAL_CRYPTO_STATUS_HALTED: "Crypto trading halted",
  TERMINAL_CRYPTO_STATUS_REDEMPTION_ONLY: "Crypto market set to redemption only",
  TERMINAL_CRYPTO_STATUS_CLOSED: "Crypto market closed",
  TERMINAL_CRYPTO_STATUS_DRAFT: "Crypto market returned to draft",
  TERMINAL_CRYPTO_FEE_CONFIG_UPDATED: "Crypto fee configuration updated",
  TERMINAL_CRYPTO_REVENUE_SWEEP: "Crypto revenue swept",
  TERMINAL_CRYPTO_CONTRIBUTION_PROTECTED_RESERVE: "Protected reserve contribution recorded",
  TERMINAL_CRYPTO_CONTRIBUTION_STABILIZATION_FUND: "Stabilization contribution recorded",
  TERMINAL_CRYPTO_CONTRIBUTION_REVENUE_TO_STABILIZATION: "Revenue moved to stabilization",
  TERMINAL_CRYPTO_RECON_ISSUE_RESOLVED: "Crypto reconciliation issue resolved",
  TERMINAL_CRYPTO_RECON_ISSUE_REOPENED: "Crypto reconciliation issue reopened",
  TERMINAL_CRYPTO_ORDER_FILLED: "Crypto order filled",
  TERMINAL_CRYPTO_ORDER_REJECTED: "Crypto order rejected",
  TERMINAL_CRYPTO_ORDER_FAILED: "Crypto order failed",
  TERMINAL_PORTFOLIO_CREATED: "Portfolio created",
  TERMINAL_PORTFOLIO_ARCHIVED: "Portfolio archived",
  TERMINAL_BOND_COUPON_CREDITED: "Bond coupon credited",
  TERMINAL_BOND_REDEMPTION_CREDITED: "Bond redemption credited",
  TERMINAL_ORDER_SUBMITTED: "Order submitted",
  TERMINAL_ORDER_PLACED: "Order placed",
  TERMINAL_ORDER_FILLED: "Order filled",
  TERMINAL_ORDER_PARTIALLY_FILLED: "Order partially filled",
  TERMINAL_ORDER_CANCELLED: "Order cancelled",
  TERMINAL_ORDER_CANCEL_REJECTED: "Order cancellation failed",
  TERMINAL_ORDER_SUBMISSION_UNCERTAIN: "Order awaiting reconciliation",
  TERMINAL_ORDER_REJECTED: "Order rejected",
  TERMINAL_ORDER_FAILED: "Order failed",
  TERMINAL_SCHEDULED_TRADE_CREATED: "Scheduled trade created",
  TERMINAL_SCHEDULED_TRADE_PAUSED: "Scheduled trade paused",
  TERMINAL_SCHEDULED_TRADE_RESUMED: "Scheduled trade resumed",
  TERMINAL_SCHEDULED_TRADE_CANCELLED: "Scheduled trade cancelled",
  TERMINAL_SCHEDULED_TRADE_COMPLETED: "Scheduled trade completed",
  TERMINAL_SCHEDULED_TRADE_ENDED: "Scheduled trade ended",
  TERMINAL_INVESTOR_ROLE_GRANTED: "Investor role granted",
  TERMINAL_INVESTOR_ROLE_REVOKED: "Investor role revoked",
  TERMINAL_INVESTOR_ROLE_RECONCILED: "Investor role reconciled",
  DISCORD_OUTBOX_RETRY: "Discord delivery retried",
  DISCORD_OUTBOX_REPLAY: "Discord delivery replayed",
  DISCORD_ROLE_RECONCILE: "Discord role reconciled",
  OPS_JOB_FAILED: "Operations job failed",
  TERMINAL_CRYPTO_RECON_CRITICAL: "Crypto reconciliation critical issue",
  TERMINAL_CRYPTO_RECON_WARNING: "Crypto reconciliation warning",
};

export function isPassiveHomeActivityAction(action: string): boolean {
  const key = action.trim().toUpperCase().replace(/\s+/g, "_");
  return /_RECOMMENDATION_VIEWED$|_INTELLIGENCE_VIEWED$|_VIEWED$/.test(key) && /RELATIONSHIP|RECOMMENDATION/.test(key);
}

export function formatOpsAuditActionTitle(action: string): string {
  const key = action.trim().toUpperCase().replace(/\s+/g, "_");
  if (KNOWN_TITLES[key]) return KNOWN_TITLES[key];

  return key.replace(/^TERMINAL_/, "").replace(/_/g, " ").toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
