import { TERMINAL_PRIMARY_NAV_LINKS } from "@/lib/terminal/terminal-primary-nav";

/** This application has one product and one site: Redmont Market Access. */
export type SiteKey = "terminal";
export type SiteCategory = "terminal";

export type SiteNavLink = {
  label: string;
  to: string;
  match?: string;
  exact?: boolean;
  external?: boolean;
  activePaths?: string[];
};

export type SiteSeo = {
  title: string;
  description: string;
  ogTitle?: string;
  ogDescription?: string;
};

export type SiteLoginHome = {
  panelTitle: string;
  panelDescription: string;
  panelTags: string[];
  signInEyebrow: string;
  signInTitle: string;
  signInDescription: string;
  accessTitle: string;
  accessSubtitle: string;
  accessFooter: string;
};

export type SiteConfig = {
  key: SiteKey;
  category: SiteCategory;
  entityName: string;
  displayName: string;
  shortName: string;
  description: string;
  tagline: string;
  primaryRoute: string;
  homeRoute: string;
  dashboardRoute: string;
  defaultAuthenticatedRoute: string;
  loginEyebrow: string;
  loginHome: SiteLoginHome;
  wordmarkSuffix: string;
  navLinks: SiteNavLink[];
  ctaLabel?: string;
  ctaRoute?: string;
  seo: SiteSeo;
  productionHosts: string[];
  localSubdomain?: string;
  accentClass?: string;
};

export const SITE_CONFIGS: Record<SiteKey, SiteConfig> = {
  terminal: {
    key: "terminal",
    category: "terminal",
    entityName: "Redmont Market Access",
    displayName: "Redmont Market Access",
    shortName: "Redmont Market Access",
    description: "A fictional brokerage for the Redmont virtual economy.",
    tagline: "Invest in Redmont",
    primaryRoute: "/",
    homeRoute: "/terminal",
    dashboardRoute: "/terminal",
    defaultAuthenticatedRoute: "/terminal",
    loginEyebrow: "Redmont Market Access · Sign in",
    loginHome: {
      panelTitle: "A brokerage for Redmont.",
      panelDescription: "Manage your portfolios, markets, watchlists, and orders in Redmont Market Access.",
      panelTags: ["Brokerage", "Portfolio", "Trading"],
      signInEyebrow: "Member sign-in",
      signInTitle: "Sign in to Redmont Market Access",
      signInDescription: "Access your Redmont Market Access account with Discord.",
      accessTitle: "Redmont Market Access",
      accessSubtitle: "Discord sign-in",
      accessFooter: "Portfolio · Markets · Trading",
    },
    wordmarkSuffix: "",
    navLinks: [...TERMINAL_PRIMARY_NAV_LINKS],
    seo: {
      title: "Redmont Market Access",
      description: "A fictional brokerage and portfolio platform for the Redmont virtual economy.",
      ogTitle: "Redmont Market Access",
      ogDescription: "Manage portfolios, markets, watchlists, and orders.",
    },
    // The standalone deployment domain is configured by the operator, not hard-coded here.
    productionHosts: [],
  },
};

export const SITE_KEYS = ["terminal"] as const;

export function isSiteKey(value: string): value is SiteKey {
  return value === "terminal";
}

export function getSiteConfig(_key: SiteKey = "terminal"): SiteConfig {
  return SITE_CONFIGS.terminal;
}

export function getDefaultSiteConfig(): SiteConfig {
  return SITE_CONFIGS.terminal;
}
