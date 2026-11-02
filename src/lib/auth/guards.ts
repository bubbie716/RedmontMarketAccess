import { redirect } from "@tanstack/react-router";
import type { RobinhoodUser } from "@/lib/auth/types";
import { isRobinhoodAdmin } from "@/lib/auth/permissions";
import { fetchCurrentUser } from "@/lib/auth/auth.functions";
import { isUiLabMode } from "@/lib/auth/ui-lab";
import { resolveSiteSignInPath, buildSignInSearch } from "@/lib/site/site-sign-in-path";

type GuardContext = {
  context: { user: RobinhoodUser | null };
  location: { pathname: string };
};

export function authBeforeLoad({ context, location }: GuardContext) {
  if (isUiLabMode() || context.user) return;
  throw redirect({
    to: resolveSiteSignInPath("terminal"),
    search: buildSignInSearch("terminal", location.pathname),
  });
}

export async function internalBeforeLoad({ context, location }: GuardContext) {
  if (isUiLabMode()) return;
  const user = context.user ?? (await fetchCurrentUser());
  if (!user) {
    throw redirect({
      to: resolveSiteSignInPath("terminal"),
      search: buildSignInSearch("terminal", location.pathname),
    });
  }
  if (!isRobinhoodAdmin(user)) throw redirect({ to: "/terminal" });
}
