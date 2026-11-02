import type { AccountStatus, UserTag } from "@/lib/auth/types";
import type { AccountStatus as DbAccountStatus, UserTag as DbUserTag } from "@prisma/client";

const USER_TAG_TO_DB: Record<UserTag, DbUserTag> = {
  robinhood_admin: "ROBINHOOD_ADMIN",
};

const ACCOUNT_STATUS_TO_DB: Record<AccountStatus, DbAccountStatus> = {
  active: "ACTIVE",
  restricted: "RESTRICTED",
  frozen: "FROZEN",
  pending_review: "PENDING_REVIEW",
};

const ACCOUNT_STATUS_FROM_DB: Record<DbAccountStatus, AccountStatus> = {
  ACTIVE: "active",
  RESTRICTED: "restricted",
  FROZEN: "frozen",
  PENDING_REVIEW: "pending_review",
};

export function toDbUserTag(tag: UserTag): DbUserTag {
  return USER_TAG_TO_DB[tag];
}

export function fromDbUserTags(tags: { tag: DbUserTag }[]): UserTag[] {
  return tags.flatMap((assignment) => assignment.tag === "ROBINHOOD_ADMIN" ? ["robinhood_admin"] : []);
}

export function toDbAccountStatus(status: AccountStatus): DbAccountStatus {
  return ACCOUNT_STATUS_TO_DB[status];
}

export function fromDbAccountStatus(status: DbAccountStatus): AccountStatus {
  return ACCOUNT_STATUS_FROM_DB[status];
}
