import {
  Outlet,
  Link,
  createRootRouteWithContext,
  HeadContent,
  Scripts,
  redirect,
} from "@tanstack/react-router";

import appCss from "../styles.css?url";
import { ThemeProvider, THEME_INIT_SCRIPT } from "../components/theme";
import { RouteTransitionProvider } from "@/components/navigation/route-transition";
import { NumberInputScrollGuard } from "@/components/number-input-scroll-guard";
import { TransientOverlayRouteGuard } from "@/components/ui/transient-overlay-route-guard";
import { loadRootSession } from "@/lib/auth/root-session-loader";
import type { RobinhoodUser } from "@/lib/auth/types";
import { getSiteConfig, type SiteConfig } from "@/config/sites";
import { emptyMaintenanceScopeFlags, type MaintenanceScopeFlags } from "@/lib/platform/maintenance-types";

const robinhoodSite = getSiteConfig("terminal");

function NotFoundComponent() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <div className="flex flex-1 items-center justify-center px-4">
        <div className="max-w-md text-center">
          <h1 className="text-7xl font-bold text-foreground">404</h1>
          <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
          <p className="mt-2 text-sm text-muted-foreground">That page isn&apos;t available in Redmont Market Access.</p>
          <div className="mt-6">
            <Link to="/terminal" className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
              Go to Redmont Market Access
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error }: { error: Error; reset: () => void }) {
  console.error(error);

  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <div className="flex flex-1 items-center justify-center px-4">
        <div className="max-w-md text-center">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">This page didn&apos;t load</h1>
          <p className="mt-2 text-sm text-muted-foreground">Something went wrong. Try again or return to Redmont Market Access.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => window.location.reload()} className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Try again</button>
            <a href="/terminal" className="inline-flex min-h-11 items-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground">Go to Redmont Market Access</a>
          </div>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{
  user: RobinhoodUser | null;
  site: SiteConfig;
  maintenanceScopes: MaintenanceScopeFlags;
}>()({
  beforeLoad: async ({ location }) => {
    const pathname = location.pathname;
    let user: RobinhoodUser | null = null;
    try {
      user = (await loadRootSession()).user;
    } catch (error) {
      console.error("[auth] Failed to load Redmont Market Access session", error);
    }

    const isRobinhoodApi =
      pathname === "/api/auth/discord" ||
      pathname === "/api/auth/discord/callback" ||
      pathname.startsWith("/api/cron/terminal-");
    const isRobinhoodWorkspace =
      pathname === "/" ||
      pathname === "/terminal" ||
      pathname.startsWith("/terminal/");
    // This fork exposes Redmont Market Access customer pages and API endpoints. Legacy product
    // routes, including retired legal pages and the withdrawn web operator console, redirect away.
    if (!isRobinhoodApi && !isRobinhoodWorkspace) {
      throw redirect({ to: user ? "/terminal" : "/", replace: true });
    }

    return {
      user,
      site: robinhoodSite,
      maintenanceScopes: emptyMaintenanceScopeFlags(),
    };
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, interactive-widget=resizes-content" },
      { title: "Redmont Market Access" },
      { name: "description", content: "A focused brokerage workspace for markets, portfolios, and orders." },
      { name: "author", content: "Redmont Market Access" },
      { property: "og:title", content: "Redmont Market Access" },
      { property: "og:description", content: "A focused brokerage workspace for markets, portfolios, and orders." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "shortcut icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" },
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
      <body>{children}<Scripts /></body>
    </html>
  );
}

function RootComponent() {
  return (
    <ThemeProvider>
      <RouteTransitionProvider>
        <NumberInputScrollGuard />
        <TransientOverlayRouteGuard />
        <div className="flex min-h-screen flex-col bg-background">
          <div className="flex min-h-0 flex-1 flex-col"><Outlet /></div>
        </div>
      </RouteTransitionProvider>
    </ThemeProvider>
  );
}
