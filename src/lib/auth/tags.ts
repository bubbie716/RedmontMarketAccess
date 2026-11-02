import type { RobinhoodUser, UserTag } from "@/lib/auth/types";

export function hasTag(user: RobinhoodUser, tag: UserTag): boolean {
  return user.tags.includes(tag);
}

export function canAccessInternal(user: RobinhoodUser): boolean {
  return hasTag(user, "robinhood_admin");
}

export function formatAccountStatus(status: string): string {
  return status.replace(/_/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

export function formatUserTag(_tag: UserTag): string {
  return "Redmont Market Access Admin";
}
