import { createFileRoute } from "@tanstack/react-router";
import { handleCronRoute } from "@/lib/cron/cron-http";
import { pollTreasuryDeposits } from "@/server/terminal-cash-management.service";

const POLL_INTERVAL_MS = 20_000;
const POLLS_PER_CRON_INVOCATION = 3;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// The mini PC timer calls this route once per minute; keep each invocation to three checks.
async function runExecutor() {
  const startedAt = Date.now();
  const polls: Array<Awaited<ReturnType<typeof pollTreasuryDeposits>>> = [];

  for (let index = 0; index < POLLS_PER_CRON_INVOCATION; index += 1) {
    const nextPollAt = startedAt + index * POLL_INTERVAL_MS;
    const delay = nextPollAt - Date.now();
    if (delay > 0) await wait(delay);

    const result = await pollTreasuryDeposits();
    polls.push(result);
    if (!result.ok) break;
  }

  return {
    ok: polls.every((result) => result.ok),
    treasuryDeposits: { pollCount: polls.length, polls },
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
