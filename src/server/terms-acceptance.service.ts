import { createHash } from "node:crypto";
import { prisma } from "@/server/db";
import { notifyAuditLogAfterCommit, writeAuditLogInTransaction } from "@/server/audit.service";
import type { TermsAcceptanceStatus } from "@/lib/legal/terms-acceptance.types";
import {
  TERMS_DOCUMENT_ID,
  TERMS_DOCUMENT_VERSION,
  TERMS_DOCUMENT_TEXT,
} from "@/lib/legal/terms-document";

export const TERMS_REQUIRED_VERSION_SETTING_KEY = "termsAcceptanceRequiredVersion";

const DOCUMENT_CONTENT_HASH = createHash("sha256").update(TERMS_DOCUMENT_TEXT).digest("hex");
const DOCUMENT_ACCEPTANCE_FILTER = {
  documentId: TERMS_DOCUMENT_ID,
  subjectType: "USER" as const,
  consentScope: "TERMINAL" as const,
  sourceSite: "terminal",
  acceptanceType: "AGREED" as const,
  withdrawnAt: null,
};

async function getRequiredVersion(): Promise<string> {
  const setting = await prisma.platformSetting.findUnique({
    where: { key: TERMS_REQUIRED_VERSION_SETTING_KEY },
    select: { value: true },
  });
  if (!setting) return TERMS_DOCUMENT_VERSION;
  if (typeof setting.value !== "string" || !setting.value.trim()) {
    throw new Error("TERMS_ACCEPTANCE_SETTING_INVALID");
  }
  return setting.value.trim();
}

export async function getTermsAcceptanceStatus(userId: string): Promise<TermsAcceptanceStatus> {
  const version = await getRequiredVersion();
  const subjectKey = `user:${userId}`;
  const where = { ...DOCUMENT_ACCEPTANCE_FILTER, userId, subjectKey };
  const [currentAcceptance, previousAcceptance] = await Promise.all([
    prisma.legalAcceptance.findFirst({
      where: { ...where, documentVersion: version, contentHash: DOCUMENT_CONTENT_HASH, supersededAt: null },
      select: { id: true },
    }),
    prisma.legalAcceptance.findFirst({
      where,
      select: { id: true },
    }),
  ]);

  return {
    required: !currentAcceptance,
    version,
    updatedTerms: Boolean(previousAcceptance) || version !== TERMS_DOCUMENT_VERSION,
  };
}

/** Records the exact current document version and the account identifiers at acceptance time. */
export async function acceptCurrentTermsAndPrivacyNotice(): Promise<{ accepted: true }> {
  const { readCurrentUser } = await import("@/server/auth.service");
  const user = await readCurrentUser();
  if (!user) throw new Error("UNAUTHORIZED");

  const status = await getTermsAcceptanceStatus(user.id);
  if (!status.required) return { accepted: true };

  const acceptedAt = new Date();
  const subjectKey = `user:${user.id}`;
  const acceptanceFilter = { ...DOCUMENT_ACCEPTANCE_FILTER, userId: user.id, subjectKey };
  const auditInputBase = {
    actorUserId: user.id,
    action: "TERMS_AND_PRIVACY_ACCEPTED",
    entityType: "LEGAL_ACCEPTANCE" as const,
    targetUserId: user.id,
    description: "Accepted Redmont Market Access Terms of Service and Privacy Notice",
  };

  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.legalAcceptance.findFirst({
      where: {
        ...acceptanceFilter,
        documentVersion: status.version,
        contentHash: DOCUMENT_CONTENT_HASH,
        supersededAt: null,
      },
      select: { id: true },
    });
    if (current) return { created: false as const, auditMetadata: null };

    const account = await tx.user.findUnique({
      where: { id: user.id },
      select: { discordId: true, minecraftUsername: true, minecraftUuid: true },
    });
    if (!account) throw new Error("UNAUTHORIZED");

    await tx.legalAcceptance.updateMany({
      where: { ...acceptanceFilter, supersededAt: null },
      data: { supersededAt: acceptedAt },
    });

    const acceptance = await tx.legalAcceptance.create({
      data: {
        userId: user.id,
        subjectType: "USER",
        subjectKey,
        documentId: TERMS_DOCUMENT_ID,
        documentVersion: status.version,
        contentHash: DOCUMENT_CONTENT_HASH,
        acceptanceType: "AGREED",
        consentScope: "TERMINAL",
        sourceSite: "terminal",
        acceptedAt,
      },
      select: { id: true },
    });

    const auditInput = {
      ...auditInputBase,
      actorDiscordId: account.discordId,
      entityId: acceptance.id,
      metadata: {
        source: "USER",
        documentId: TERMS_DOCUMENT_ID,
        documentVersion: status.version,
        contentHash: DOCUMENT_CONTENT_HASH,
        discordId: account.discordId,
        minecraftUsername: account.minecraftUsername,
        minecraftUuid: account.minecraftUuid,
        acceptedAt: acceptedAt.toISOString(),
      },
    };
    const auditMetadata = await writeAuditLogInTransaction(tx, auditInput);
    return { created: true as const, auditInput, auditMetadata };
  });

  if (result.created) {
    await notifyAuditLogAfterCommit(result.auditInput, result.auditMetadata);
  }

  return { accepted: true };
}
