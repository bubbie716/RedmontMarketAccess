import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import type { RobinhoodUser, UserTag } from "@/lib/auth/types";
import { hasTag } from "@/lib/auth/tags";
import {
  buildClearCookie,
  buildSetCookie,
  getSessionCookieName,
  readCookie,
  sessionMaxAgeSec,
} from "@/server/session";
import { loadUserBySessionToken, deleteSessionByToken, createUserSession } from "@/server/session.service";
import { upsertRobinhoodUserFromDiscord } from "@/server/robinhood-user.service";
import type { DiscordProfile } from "@/lib/auth/types";
import { isDatabaseConfigured } from "@/server/db";
import { getUiLabUserIfEnabled } from "@/lib/auth/ui-lab";
import { getTermsAcceptanceStatus } from "@/server/terms-acceptance.service";

const SESSION_USER_CACHE_TTL_MS = 30_000;
const sessionUserCache = new Map<string, { user: RobinhoodUser; expiresAt: number }>();

/** Test-only auth override — never honored in production builds. */
let testAuthUser: RobinhoodUser | null = null;

/** Test helper — injects the current user for integration test suites. */
export function setTestAuthUserForTests(user: RobinhoodUser | null): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error("setTestAuthUserForTests is unavailable in production");
  }
  testAuthUser = user;
}

function getCachedSessionUser(token: string): RobinhoodUser | null {
  const entry = sessionUserCache.get(token);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessionUserCache.delete(token);
    return null;
  }
  return entry.user;
}

function setCachedSessionUser(token: string, user: RobinhoodUser): void {
  sessionUserCache.set(token, { user, expiresAt: Date.now() + SESSION_USER_CACHE_TTL_MS });
}

export function invalidateSessionUserCache(token?: string): void {
  if (token) {
    sessionUserCache.delete(token);
    return;
  }
  sessionUserCache.clear();
}

/** Replace a cached session user in-place after profile/onboarding mutations. */
export function setSessionUserCacheForCurrentRequest(user: RobinhoodUser): void {
  try {
    const cookieHeader = getRequestHeader("cookie");
    const token = readCookie(getSessionCookieName(), cookieHeader);
    if (token) setCachedSessionUser(token, user);
  } catch {
    /* no request context */
  }
}

export async function readCurrentUser(): Promise<RobinhoodUser | null> {
  // UI LAB ONLY — DO NOT ENABLE IN PRODUCTION
  const labUser = getUiLabUserIfEnabled();
  if (labUser) return labUser;

  if (testAuthUser && process.env.NODE_ENV !== "production") {
    return testAuthUser;
  }

  if (!isDatabaseConfigured()) return null;

  const cookieHeader = getRequestHeader("cookie");
  const token = readCookie(getSessionCookieName(), cookieHeader);
  if (!token) return null;

  const cached = getCachedSessionUser(token);
  if (cached) return cached;

  const user = await loadUserBySessionToken(token);
  if (user) setCachedSessionUser(token, user);
  return user;
}

export function clearUserSession(requestHost?: string): void {
  setResponseHeader("Set-Cookie", buildClearCookie(getSessionCookieName(), requestHost));
}

export async function issueUserSession(user: RobinhoodUser): Promise<string | null> {
  const token = await createUserSession(user.id);
  if (!token) return null;
  setResponseHeader("Set-Cookie", buildSetCookie(getSessionCookieName(), token, sessionMaxAgeSec()));
  return token;
}

export async function logoutCurrentUser(): Promise<void> {
  const cookieHeader = getRequestHeader("cookie");
  const requestHost = getRequestHeader("host") ?? undefined;
  const token = readCookie(getSessionCookieName(), cookieHeader);
  if (token) {
    invalidateSessionUserCache(token);
    await deleteSessionByToken(token);
  }
  clearUserSession(requestHost);
}

export async function loginWithDiscordProfile(
  profile: DiscordProfile,
): Promise<{ user: RobinhoodUser; sessionToken: string } | null> {
  if (!isDatabaseConfigured()) return null;

  const provisioned = await upsertRobinhoodUserFromDiscord(profile);
  const user = provisioned.user;
  if (provisioned.created) {
    try {
      const { grantTerminalInvestorRoleAfterSignup } = await import(
        "@/server/discord-product-role.service"
      );
      await grantTerminalInvestorRoleAfterSignup({
        userId: user.id,
        discordUserId: user.discordId,
      });
    } catch {
      console.warn("[discord role] signup role assignment could not be attempted.");
    }
  }

  const sessionToken = await createUserSession(user.id);
  if (!sessionToken) return null;

  return { user, sessionToken };
}

export async function getCurrentUser(): Promise<RobinhoodUser | null> {
  return readCurrentUser();
}

export async function requireAuthenticatedUser(): Promise<RobinhoodUser> {
  // UI LAB ONLY — DO NOT ENABLE IN PRODUCTION
  const labUser = getUiLabUserIfEnabled();
  if (labUser) return labUser;
  if (testAuthUser && process.env.NODE_ENV !== "production") {
    return testAuthUser;
  }
  const user = await readCurrentUser();
  if (!user) throw new Error("UNAUTHORIZED");
  if (user.accountStatus === "frozen" || user.accountStatus === "restricted") {
    throw new Error("ACCOUNT_RESTRICTED");
  }
  return user;
}

export async function requireAuth(): Promise<RobinhoodUser> {
  const user = await requireAuthenticatedUser();
  const termsAcceptance = await getTermsAcceptanceStatus(user.id);
  if (termsAcceptance.required) throw new Error("TERMS_ACCEPTANCE_REQUIRED");
  return user;
}

export async function requireTag(tag: UserTag | UserTag[]): Promise<RobinhoodUser> {
  // UI LAB ONLY — DO NOT ENABLE IN PRODUCTION
  const labUser = getUiLabUserIfEnabled();
  if (labUser) return labUser;
  const user = await requireAuth();
  const tags = Array.isArray(tag) ? tag : [tag];
  if (!tags.some((t) => hasTag(user, t))) throw new Error("FORBIDDEN");
  return user;
}

export async function requireInternalRole(): Promise<RobinhoodUser> {
  // UI LAB ONLY — DO NOT ENABLE IN PRODUCTION
  const labUser = getUiLabUserIfEnabled();
  if (labUser) return labUser;
  const { requireRobinhoodAdmin } = await import("@/server/permissions.service");
  return requireRobinhoodAdmin();
}
