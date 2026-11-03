import { TerminalSignInPage } from "@/components/terminal/terminal-sign-in-page";

export function TerminalNotFoundPage() {
  return <TerminalSignInPage variant="not-found" />;
}

export function TerminalErrorPage({ onRetry }: { onRetry: () => void }) {
  return <TerminalSignInPage variant="error" onRetry={onRetry} />;
}
