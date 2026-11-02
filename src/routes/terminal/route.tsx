import { createFileRoute, Outlet } from "@tanstack/react-router";
import { authBeforeLoad } from "@/lib/auth/guards";
import { TerminalAppShell } from "@/components/terminal/terminal-app-shell";
import { fetchTerminalHome } from "@/lib/terminal/terminal.functions";

export const Route = createFileRoute("/terminal")({
  beforeLoad: authBeforeLoad,
  staleTime: 30_000,
  loader: async () => {
    try {
      const home = await fetchTerminalHome();
      return {
        mode: home.mode,
        marketStatus: home.dashboard.marketStatus,
        marketDataAvailable: home.dashboard.marketDataAvailable,
      };
    } catch {
      return {
        mode: "unavailable" as const,
        marketStatus: null,
        marketDataAvailable: false,
      };
    }
  },
  component: TerminalLayoutRoute,
});

function TerminalLayoutRoute() {
  const { mode, marketStatus, marketDataAvailable } = Route.useLoaderData();
  return (
    <TerminalAppShell
      mode={mode}
      marketStatus={marketStatus}
      marketDataAvailable={marketDataAvailable}
    >
      <Outlet />
    </TerminalAppShell>
  );
}
