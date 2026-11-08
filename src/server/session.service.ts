import crypto from "node:crypto";
import { randomToken } from "@/server/crypto";
import { prisma } from "@/server/db";
import { loadRobinhoodUserById } from "@/server/robinhood-user.service";
import { sessionMaxAgeSec } from "@/server/session";
import type { RobinhoodUser } from "@/lib/auth/types";

function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function createUserSession(userId: string): Promise<string | null> {
  const sessionToken = randomToken(32);
  const expiresAt = new Date(Date.now() + sessionMaxAgeSec() * 1000);

  await prisma.session.create({
    data: {
      userId,
      sessionToken: hashSessionToken(sessionToken),
      expiresAt,
    },
  });

  return sessionToken;
}

export async function loadUserBySessionToken(token: string): Promise<RobinhoodUser | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const session = await prisma.session.findUnique({
        where: { sessionToken: hashSessionToken(token) },
        select: { id: true, userId: true, expiresAt: true },
      });

      if (!session) return null;

      if (session.expiresAt.getTime() < Date.now()) {
        await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
        return null;
      }

      return loadRobinhoodUserById(session.userId);
    } catch (error) {
      const isTransient =
        error instanceof Error &&
        "code" in error &&
        (error as { code?: string }).code === "P1001" &&
        attempt === 0;

      if (isTransient) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }

      console.error("[session] Failed to load session", error);
      return null;
    }
  }

  return null;
}

export async function deleteSessionByToken(token: string): Promise<void> {
  await prisma.session.deleteMany({ where: { sessionToken: hashSessionToken(token) } });
}

export async function authenticateAndCreateSession(user: RobinhoodUser): Promise<string | null> {
  return createUserSession(user.id);
}
