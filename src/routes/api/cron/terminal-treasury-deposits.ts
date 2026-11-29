import { createFileRoute } from "@tanstack/react-router";
import { handleCronRoute } from "@/lib/cron/cron-http";
import { pollTreasuryDeposits } from "@/server/terminal-cash-management.service";
import { pollTseBondCashflows } from "@/server/terminal-bond-cashflow.service";
import { isPaperTradingEnabled } from "@/server/paper-trading-mode.service";
import { pollTerminalMeridianFlows } from "@/server/terminal-meridian-flows.service";

// The mini PC timer calls this route every 5 seconds; run one check per invocation.
async function runExecutor() {
  if (isPaperTradingEnabled()) {
    // Paper mode only permits read-only detection of explicitly unallocated RMA firm receipts.
    const treasuryDeposits = await pollTreasuryDeposits();
    if ("status" in treasuryDeposits && treasuryDeposits.status === "paper_trading_enabled") {
      const meridianFlows = await pollTerminalMeridianFlows();
      return { ok: true, skipped: "paper_trading_enabled", treasuryDeposits: null, bondCashflows: null, meridianFlows };
    }
    const meridianFlows = await pollTerminalMeridianFlows();
    return {
      ok: treasuryDeposits.ok && meridianFlows.ok,
      paperTrading: true,
      treasuryDeposits: { pollCount: 1, polls: [treasuryDeposits] },
      bondCashflows: null,
      meridianFlows,
    };
  }
  const treasuryDeposits = await pollTreasuryDeposits();
  const meridianFlows = await pollTerminalMeridianFlows();
  const bondCashflows = await pollTseBondCashflows();
  return {
    ok: treasuryDeposits.ok && meridianFlows.ok,
    treasuryDeposits: { pollCount: 1, polls: [treasuryDeposits] },
    bondCashflows,
    meridianFlows,
  };
}

export const Route = createFileRoute("/api/cron/terminal-treasury-deposits")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleCronRoute(request, "terminal-treasury-deposits", runExecutor),
      POST: ({ request }) =>
        handleCronRoute(request, "terminal-treasury-deposits", runExecutor),
    },
  },
});
