import { createServerFn } from "@tanstack/react-start";

/** Returns membership for the current session only; Discord credentials stay server-side. */
export const fetchCurrentDiscordGuildMembership = createServerFn({ method: "POST" }).handler(
  async () => {
    const [{ readCurrentUser }, { getRmaDiscordGuildMembership }] = await Promise.all([
      import("@/server/auth.service"),
      import("@/server/discord-membership.service"),
    ]);
    const user = await readCurrentUser();
    if (!user?.discordId) return "unknown" as const;
    return getRmaDiscordGuildMembership(user.discordId);
  },
);
