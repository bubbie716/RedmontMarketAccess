/** Redmont Market Access account and authorization types. */
export type UserTag = "robinhood_admin";

export type AccountStatus = "active" | "restricted" | "frozen" | "pending_review";

export interface RobinhoodUser {
  id: string;
  discordId: string;
  discordUsername: string;
  avatarUrl: string | null;
  email: string | null;
  minecraftUsername: string | null;
  minecraftVerifiedAt?: string | null;
  tags: UserTag[];
  accountStatus: AccountStatus;
  internalAccess: boolean;
  createdAt: string;
  lastLoginAt: string;
}

export interface DiscordProfile {
  id: string;
  username: string;
  global_name?: string | null;
  avatar: string | null;
  email?: string | null;
}
