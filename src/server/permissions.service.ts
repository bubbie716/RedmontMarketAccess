import type { RobinhoodUser } from "@/lib/auth/types";
import { isRobinhoodAdmin } from "@/lib/auth/permissions";
import { requireAuth } from "@/server/auth.service";

/** All privileged operations in this standalone app are Redmont Market Access operations. */
export async function requireRobinhoodAdmin(): Promise<RobinhoodUser> {
  const { getUiLabUserIfEnabled } = await import("@/lib/auth/ui-lab");
  const user = getUiLabUserIfEnabled() ?? (await requireAuth());
  if (!isRobinhoodAdmin(user)) throw new Error("FORBIDDEN");
  return user;
}
