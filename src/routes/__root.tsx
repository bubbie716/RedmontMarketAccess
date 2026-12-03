import {
  Link,
  Outlet,
  createRootRouteWithContext,
  HeadContent,
  Scripts,
  redirect,
  useRouteContext,
  useRouterState,
} from "@tanstack/react-router";

import appCss from "../styles.css?url";
import { ThemeProvider, THEME_INIT_SCRIPT } from "../components/theme";
import { RouteTransitionProvider } from "@/components/navigation/route-transition";
import { NumberInputScrollGuard } from "@/components/number-input-scroll-guard";
import { TransientOverlayRouteGuard } from "@/components/ui/transient-overlay-route-guard";
import { loadRootSession } from "@/lib/auth/root-session-loader";
import type { RobinhoodUser } from "@/lib/auth/types";
import { getSiteConfig, type SiteConfig } from "@/config/sites";
import {
  TerminalErrorPage,
  TerminalNotFoundPage,
} from "@/components/terminal/terminal-status-pages";
import { TermsAcceptanceDialog } from "@/components/site/terms-acceptance-dialog";
import { DiscordInvitePrompt } from "@/components/site/discord-invite-prompt";
import { TerminalAnnouncementDialog } from "@/components/site/terminal-announcement-dialog";
import type { TermsAcceptanceStatus } from "@/lib/legal/terms-acceptance.types";
import { TERMS_DOCUMENT_VERSION } from "@/lib/legal/terms-document";
import {
  emptyMaintenanceScopeFlags,
  isAnyMaintenanceScopeActive,
  type MaintenanceScopeFlags,
} from "@/lib/platform/maintenance-types";

const robinhoodSite = getSiteConfig("terminal");

function NotFoundComponent() {
  return <TerminalNotFoundPage />;
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  return (
    <ThemeProvider>
      <TerminalErrorPage onRetry={reset} />
    </ThemeProvider>
  );
}

export const Route = createRootRouteWithContext<{
  user: RobinhoodUser | null;
  maintenanceStaff: boolean;
  site: SiteConfig;
  maintenanceScopes: MaintenanceScopeFlags;
  termsAcceptance: TermsAcceptanceStatus;
}>()({
  beforeLoad: async ({ location }) => {
    const pathname = location.pathname;
    let user: RobinhoodUser | null = null;
    let maintenanceStaff = false;
    let maintenanceScopes = emptyMaintenanceScopeFlags();
    let termsAcceptance: TermsAcceptanceStatus = {
      required: false,
      version: TERMS_DOCUMENT_VERSION,
      updatedTerms: false,
    };
    try {
      const session = await loadRootSession();
      user = session.user;
      maintenanceStaff = session.maintenanceStaff;
      maintenanceScopes = session.maintenanceScopes;
      termsAcceptance = session.termsAcceptance;
    } catch (error) {
      console.error("[auth] Failed to load Redmont Market Access session", error);
    }

    const isRobinhoodApi =
      pathname === "/api/auth/discord" ||
      pathname === "/api/auth/discord/callback" ||
      pathname.startsWith("/api/cron/terminal-");
    const isMaintenancePage = pathname === "/maintenance";
    const isTermsPage = pathname === "/terms";
    const maintenanceActive = isAnyMaintenanceScopeActive(maintenanceScopes);

    // Keep Discord sign-in and scheduled deposit processing available during maintenance.
    if (isRobinhoodApi)
      return { user, maintenanceStaff, site: robinhoodSite, maintenanceScopes, termsAcceptance };

    const isTerminalWorkspace = pathname === "/terminal" || pathname.startsWith("/terminal/");
    if (
      termsAcceptance.required &&
      !isTerminalWorkspace &&
      !isTermsPage &&
      !(isMaintenancePage && maintenanceActive)
    ) {
      throw redirect({ to: "/terminal", replace: true });
    }

    if (isMaintenancePage) {
      if (!maintenanceActive) {
        throw redirect({ to: user ? "/terminal" : "/", replace: true });
      }
      if (maintenanceStaff) {
        throw redirect({ to: "/terminal", replace: true });
      }
      return { user, maintenanceStaff, site: robinhoodSite, maintenanceScopes, termsAcceptance };
    }

    if (maintenanceActive && !maintenanceStaff && !isTermsPage) {
      throw redirect({ to: "/maintenance", replace: true });
    }

    const isRobinhoodWorkspace =
      pathname === "/" || pathname === "/terminal" || pathname.startsWith("/terminal/");
    const isPublicInfoPage = pathname === "/terms" || pathname === "/support";
    // This fork exposes the customer workspace, public information placeholders, and API endpoints.
    // Legacy product routes and the withdrawn web operator console redirect away.
    if (!isRobinhoodApi && !isRobinhoodWorkspace && !isPublicInfoPage) {
      throw redirect({ to: user ? "/terminal" : "/", replace: true });
    }

    return {
      user,
      maintenanceStaff,
      site: robinhoodSite,
      maintenanceScopes,
      termsAcceptance,
    };
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, interactive-widget=resizes-content",
      },
      { title: "Redmont Market Access" },
      {
        name: "description",
        content: "A focused brokerage workspace for markets, portfolios, and orders.",
      },
      { name: "author", content: "Redmont Market Access" },
      { property: "og:title", content: "Redmont Market Access" },
      {
        property: "og:description",
        content: "A focused brokerage workspace for markets, portfolios, and orders.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "shortcut icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { user, termsAcceptance } = useRouteContext({ from: "__root__" });
  const normalizedPathname = pathname.replace(/\/+$/, "") || "/";
  const isFooterExcludedPage = normalizedPathname === "/terms" || normalizedPathname === "/support";
  const isTerminalPage =
    normalizedPathname === "/terminal" || normalizedPathname.startsWith("/terminal/");

  return (
    <ThemeProvider>
      <RouteTransitionProvider>
        <NumberInputScrollGuard />
        <TransientOverlayRouteGuard />
        <div className="flex min-h-screen flex-col bg-background">
          <div className="flex min-h-0 flex-1 flex-col">
            <Outlet />
          </div>
          {termsAcceptance.required ? (
            <TermsAcceptanceDialog updatedTerms={termsAcceptance.updatedTerms} />
          ) : null}
          {user && !termsAcceptance.required ? <TerminalAnnouncementDialog key={user.id} /> : null}
          {user && normalizedPathname === "/terminal" && !termsAcceptance.required ? (
            <DiscordInvitePrompt key={user.id} userId={user.id} />
          ) : null}
          {!isFooterExcludedPage ? (
            <footer
              className={`mt-auto border-t border-border bg-background text-muted-foreground ${
                isTerminalPage ? "pb-[calc(3rem+env(safe-area-inset-bottom))] md:pb-0" : ""
              }`}
            >
              <nav
                aria-label="Site footer"
                className="mx-auto flex max-w-[1400px] items-center justify-end gap-6 px-4 py-5 text-xs sm:px-6"
              >
                <Link to="/terms" className="transition-colors hover:text-foreground">
                  Terms &amp; Privacy Notice
                </Link>
                <Link to="/support" className="transition-colors hover:text-foreground">
                  Support
                </Link>
              </nav>
            </footer>
          ) : null}
        </div>
      </RouteTransitionProvider>
    </ThemeProvider>
  );
}
