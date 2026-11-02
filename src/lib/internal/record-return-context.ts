import { isSafeInternalFrom } from "@/lib/internal/record-workspace-search";

export function parseReturnPath(from: string | undefined | null): {
  pathname: string;
  search: Record<string, string>;
  label: string;
} | null {
  if (!isSafeInternalFrom(from)) return null;
  try {
    const url = new URL(from, "https://robinhood.local");
    const search: Record<string, string> = {};
    url.searchParams.forEach((value, key) => {
      search[key] = value;
    });
    const pathname = url.pathname;
    let label = "Back";
    if (pathname.startsWith("/internal/terminal/inbox")) {
      label = "Redmont Market Access Inbox";
    } else if (pathname.startsWith("/internal/terminal/portfolios")) {
      label = "Portfolios";
    } else if (pathname.startsWith("/internal/terminal/orders")) {
      label = "Orders";
    } else if (pathname.startsWith("/internal/terminal/crypto")) {
      label = "Crypto markets";
    } else if (pathname.startsWith("/internal/terminal/investors")) {
      label = "Investors";
    } else if (pathname === "/internal" || pathname === "/internal/terminal") {
      label = "Home";
    }
    return { pathname, search, label };
  } catch {
    return null;
  }
}
