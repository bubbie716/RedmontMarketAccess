import { createFileRoute } from "@tanstack/react-router";
import { InternalPageShell } from "@/components/internal/internal-page-shell";
import { InternalPlatformSettingsSections } from "@/components/internal/internal-platform-settings-sections";
import {
  fetchMaintenanceModeSettings,
} from "@/lib/platform/platform-settings.functions";
import { maintenanceScopesForInternalSettings } from "@/lib/platform/maintenance-types";
import { validateDevSiteSearch } from "@/lib/site/preserve-dev-site-search";
import { internalDocumentTitle } from "@/lib/internal/internal-document-title";

export type TerminalSettingsSearch = {
  site?: string;
  section?: "maintenance" | "discord" | string;
};

export const Route = createFileRoute("/internal/terminal/settings")({
  validateSearch: (s: Record<string, unknown>): TerminalSettingsSearch => ({
    site: validateDevSiteSearch(s).site,
    section: typeof s.section === "string" && s.section.trim() ? s.section.trim() : undefined,
  }),
  loader: async () => {
    const maintenance = await fetchMaintenanceModeSettings();
    return { maintenance };
  },
  head: ({ match }) => ({
    meta: [
      {
        title: internalDocumentTitle(
          "Redmont Market Access Settings",
          (match.search as { site?: string }).site ?? "terminal",
        ),
      },
    ],
  }),
  component: TerminalInternalSettingsPage,
});

function TerminalInternalSettingsPage() {
  const data = Route.useLoaderData();

  return (
    <InternalPageShell
      title="Redmont Market Access Settings"
      description="Control Redmont Market Access customer access during maintenance."
    >
      <p className="mb-4 max-w-2xl text-[13px] text-muted-foreground">
        Manage the Redmont Market Access market workspace only. Connected services are not changed here.
      </p>
      <InternalPlatformSettingsSections
        data={data}
        maintenanceScopes={maintenanceScopesForInternalSettings("terminal")}
        section="maintenance"
        siteKey="terminal"
      />
    </InternalPageShell>
  );
}
