import { createFileRoute } from "@tanstack/react-router";
import { TerminalSignInPage } from "@/components/terminal/terminal-sign-in-page";

type HomeSearch = { redirect?: string; error?: string };

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): HomeSearch => ({
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
    error: typeof search.error === "string" ? search.error : undefined,
  }),
  head: () => ({ meta: [{ title: "Sign in — Redmont Market Access" }] }),
  component: HomePage,
});

function HomePage() {
  const { redirect, error } = Route.useSearch();
  return <TerminalSignInPage redirectTo={redirect} error={error} />;
}
