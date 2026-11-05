import { createFileRoute } from "@tanstack/react-router";
import { handleCronRoute } from "@/lib/cron/cron-http";
import { pollTreasuryDeposits } from "@/server/terminal-cash-management.service";
import { pollTseBondCashflows } from "@/server/terminal-bond-cashflow.service";

// The mini PC timer calls this route every 5 seconds; run one check per invocation.
async function runExecutor() {
  const treasuryDeposits = await pollTreasuryDeposits();
  const bondCashflows = await pollTseBondCashflows();
  return {
    ok: treasuryDeposits.ok,
    treasuryDeposits: { pollCount: 1, polls: [treasuryDeposits] },
    bondCashflows,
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
