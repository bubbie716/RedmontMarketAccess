import { createFileRoute } from "@tanstack/react-router";
import { TerminalSignInPage } from "@/components/terminal/terminal-sign-in-page";
import { fetchMaintenancePageNotice } from "@/lib/platform/platform-settings.functions";

export const Route = createFileRoute("/maintenance")({
  loader: () => fetchMaintenancePageNotice(),
  head: () => ({
    meta: [
      { title: "Maintenance — Redmont Market Access" },
      { name: "description", content: "Redmont Market Access is temporarily unavailable for maintenance." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: MaintenancePage,
});

function MaintenancePage() {
  const { message } = Route.useLoaderData();
  return <TerminalSignInPage variant="maintenance" message={message} />;
}
