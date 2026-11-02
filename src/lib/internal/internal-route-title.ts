/**
 * Deterministic internal console header titles from the URL pathname.
 * Same on SSR and client hydration — never reads module-global or prior-route state.
 */

export function resolveInternalRouteTitle(pathname: string): string {
  const path = normalizeInternalPath(pathname);

  if (path === "/internal" || path === "/internal/terminal") {
    return "Home";
  }

  const rules: Array<{ test: RegExp; title: string }> = [
    { test: /^\/internal\/terminal\/inbox/, title: "Redmont Market Access Inbox" },
    { test: /^\/internal\/terminal\/investors/, title: "Investors" },
    { test: /^\/internal\/terminal\/portfolios\/[^/]+/, title: "Portfolio" },
    { test: /^\/internal\/terminal\/portfolios$/, title: "Portfolios" },
    { test: /^\/internal\/terminal\/orders\/[^/]+/, title: "Order" },
    { test: /^\/internal\/terminal\/orders$/, title: "Orders" },
    { test: /^\/internal\/terminal\/crypto\/[^/]+/, title: "Crypto market" },
    { test: /^\/internal\/terminal\/crypto$/, title: "Crypto markets" },
    { test: /^\/internal\/terminal\/system/, title: "Redmont Market Access System" },
    { test: /^\/internal\/terminal\/settings/, title: "Redmont Market Access Settings" },
  ];

  for (const rule of rules) {
    if (rule.test.test(path)) return rule.title;
  }

  return "Operations";
}

function normalizeInternalPath(pathname: string): string {
  if (!pathname) return "/internal";
  const withoutQuery = pathname.split(/[?#]/, 1)[0] ?? pathname;
  const trimmed = withoutQuery.replace(/\/+$/, "") || "/";
  return trimmed.startsWith("/internal") ? trimmed : trimmed;
}
