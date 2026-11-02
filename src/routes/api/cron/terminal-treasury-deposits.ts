import { createFileRoute } from "@tanstack/react-router";
import { handleCronRoute } from "@/lib/cron/cron-http";
import { pollTreasuryDeposits } from "@/server/terminal-cash-management.service";

// The mini PC timer calls this route every 20 seconds; run one check per invocation.
async function runExecutor() {
  const result = await pollTreasuryDeposits();
  return { ok: result.ok, treasuryDeposits: { pollCount: 1, polls: [result] } };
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
