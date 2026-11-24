/** Staff IDs allowed through site and terminal maintenance gates. */
export function isMaintenanceStaffDiscordId(discordId: string | null | undefined): boolean {
  if (!discordId) return false;
  const staffIds = new Set(
    (process.env.ROBINHOOD_MAINTENANCE_STAFF_DISCORD_IDS ?? "")
      .split(/[,\s]+/)
      .map((value) => value.trim())
      .filter((value) => /^\d{16,22}$/.test(value)),
  );
  return staffIds.has(discordId);
}
