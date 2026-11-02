import { useRouteContext } from "@tanstack/react-router";
import type { RobinhoodUser } from "@/lib/auth/types";

export function useCurrentUser(): RobinhoodUser | null {
  const { user } = useRouteContext({ from: "__root__" });
  return user ?? null;
}

export function useIsAuthenticated(): boolean {
  return useCurrentUser() != null;
}

export function useRequireCurrentUser(): RobinhoodUser {
  const user = useCurrentUser();
  if (!user) throw new Error("useRequireCurrentUser called without authenticated user");
  return user;
}
