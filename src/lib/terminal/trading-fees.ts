/** RMA platform fee applied to each filled buy or sell order. */
export const TERMINAL_TRADING_FEE_BPS = 250;
export const TERMINAL_TRADING_FEE_RATE = TERMINAL_TRADING_FEE_BPS / 10_000;
export const TERMINAL_TRADING_FEE_LABEL = `${TERMINAL_TRADING_FEE_BPS / 100}%`;

/** Brokerage fees are rounded to cents. */
export function estimateTerminalTradingFee(grossValue: number): number {
  return Number((grossValue * TERMINAL_TRADING_FEE_RATE).toFixed(2));
}
