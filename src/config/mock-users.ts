import type { AccountStatus, UserTag } from "@/lib/auth/types";

/** Development-only identity overrides for the standalone Redmont Market Access app. */
export interface MockUserOverride {
  tags?: UserTag[];
  accountStatus?: AccountStatus;
  minecraftUsername?: string;
}

export const MOCK_USER_OVERRIDES: Record<string, MockUserOverride> = {
  "000000000000000001": { tags: ["robinhood_admin"], minecraftUsername: "VaultSeeker" },
  "000000000000000002": { tags: [], minecraftUsername: "HarborLine" },
  "000000000000000003": { tags: [], minecraftUsername: "TerminalDev" },
};

export function getMockUserOverride(discordId: string): MockUserOverride | undefined {
  return MOCK_USER_OVERRIDES[discordId];
}
