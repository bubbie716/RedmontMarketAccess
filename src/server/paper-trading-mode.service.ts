/** Server-only global paper-trading switch. Never expose this through a VITE_ variable. */
export function isPaperTradingEnabled(): boolean {
  const value = process.env.ROBINHOOD_PAPER_TRADING?.trim().toLowerCase();
  return value === "true" || value === "1" || value === "yes";
}

export function assertLiveCashOperationsEnabled(): void {
  if (isPaperTradingEnabled()) {
    throw new Error("Deposits and withdrawals are unavailable while paper trading is enabled.");
  }
}
