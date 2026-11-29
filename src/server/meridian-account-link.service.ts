import type { RobinhoodUser } from "@/lib/auth/types";
import { isDatabaseConfigured, prisma } from "@/server/db";
import {
  encryptMeridianAccountNumber,
  lookupMeridianAccount,
  lookupMeridianPlayer,
  MeridianApiError,
} from "@/server/meridian-api";

function requireDatabase(): void {
  if (!isDatabaseConfigured()) throw new Error("Account records are temporarily unavailable.");
}

export async function setMeridianAccountLink(input: {
  user: RobinhoodUser;
  businessAccountId: string | null;
  accountNumber: string | null;
}): Promise<{ linked: boolean; last4: string | null; recipientName: string | null }> {
  requireDatabase();
  const { user, businessAccountId } = input;

  if (businessAccountId) {
    const owned = await prisma.terminalBusinessAccount.findFirst({
      where: { id: businessAccountId, ownerUserId: user.id },
      select: { id: true },
    });
    if (!owned) throw new Error("Business account not found or access denied.");
  }

  if (input.accountNumber === null) {
    if (businessAccountId) {
      await prisma.terminalBusinessAccount.updateMany({
        where: { id: businessAccountId, ownerUserId: user.id },
        data: {
          meridianAccountNumberEncrypted: null,
          meridianAccountNumberLast4: null,
          meridianRecipientName: null,
        },
      });
    } else {
      await prisma.userTerminalSettings.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          meridianAccountNumberEncrypted: null,
          meridianAccountNumberLast4: null,
          meridianRecipientName: null,
        },
        update: {
          meridianAccountNumberEncrypted: null,
          meridianAccountNumberLast4: null,
          meridianRecipientName: null,
        },
      });
    }
    return { linked: false, last4: null, recipientName: null };
  }

  const accountNumber = input.accountNumber.replace(/\s+/g, "");
  if (!/^\d{8}$/.test(accountNumber)) {
    throw new Error("Meridian account numbers must be exactly 8 digits.");
  }
  const verifiedUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { minecraftUsername: true, minecraftUuid: true, minecraftVerifiedAt: true },
  });
  if (
    !verifiedUser?.minecraftVerifiedAt ||
    !verifiedUser.minecraftUuid ||
    !verifiedUser.minecraftUsername
  ) {
    throw new Error("Verify your Minecraft account before linking a Meridian account.");
  }

  let account: Awaited<ReturnType<typeof lookupMeridianAccount>>;
  let player: Awaited<ReturnType<typeof lookupMeridianPlayer>>;
  try {
    [account, player] = await Promise.all([
      lookupMeridianAccount(accountNumber, "business"),
      lookupMeridianPlayer(verifiedUser.minecraftUsername, "business"),
    ]);
  } catch (error) {
    if (error instanceof MeridianApiError) {
      throw new Error(
        error.kind === "rejected"
          ? "Meridian couldn’t find an active account with that number."
          : "Meridian account verification is temporarily unavailable. Please try again.",
      );
    }
    throw error;
  }
  if (player.recipientUuid.toLowerCase() !== verifiedUser.minecraftUuid.toLowerCase()) {
    throw new Error("The verified Minecraft account did not match Meridian’s recipient record.");
  }

  const encrypted = await encryptMeridianAccountNumber(accountNumber);
  const last4 = accountNumber.slice(-4);
  if (businessAccountId) {
    const saved = await prisma.terminalBusinessAccount.updateMany({
      where: { id: businessAccountId, ownerUserId: user.id },
      data: {
        meridianAccountNumberEncrypted: encrypted,
        meridianAccountNumberLast4: last4,
        meridianRecipientName: account.recipientName,
      },
    });
    if (saved.count !== 1) throw new Error("Business account not found or access denied.");
  } else {
    await prisma.userTerminalSettings.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        meridianAccountNumberEncrypted: encrypted,
        meridianAccountNumberLast4: last4,
        meridianRecipientName: account.recipientName,
      },
      update: {
        meridianAccountNumberEncrypted: encrypted,
        meridianAccountNumberLast4: last4,
        meridianRecipientName: account.recipientName,
      },
    });
  }
  return { linked: true, last4, recipientName: account.recipientName };
}

export async function getMeridianLinkForPortfolio(userId: string, portfolioId: string): Promise<{
  destination: "PLAYER" | "MERIDIAN";
  accountNumberEncrypted: string | null;
  last4: string | null;
  recipientName: string | null;
}> {
  requireDatabase();
  const portfolio = await prisma.terminalPortfolio.findFirst({
    where: {
      id: portfolioId,
      status: "ACTIVE",
      OR: [
        { ownerType: "PERSONAL", ownerUserId: userId, businessAccountId: null },
        { ownerType: "BUSINESS", businessAccount: { is: { ownerUserId: userId } } },
      ],
    },
    select: {
      ownerType: true,
      businessAccountId: true,
      businessAccount: {
        select: {
          ownerUserId: true,
          meridianAccountNumberEncrypted: true,
          meridianAccountNumberLast4: true,
          meridianRecipientName: true,
        },
      },
    },
  });
  if (!portfolio) throw new Error("That portfolio is unavailable.");
  if (portfolio.ownerType === "BUSINESS") {
    if (portfolio.businessAccount?.ownerUserId !== userId) throw new Error("That portfolio is unavailable.");
    const link = portfolio.businessAccount;
    return {
      destination: link?.meridianAccountNumberEncrypted ? "MERIDIAN" : "PLAYER",
      accountNumberEncrypted: link?.meridianAccountNumberEncrypted ?? null,
      last4: link?.meridianAccountNumberLast4 ?? null,
      recipientName: link?.meridianRecipientName ?? null,
    };
  }
  const settings = await prisma.userTerminalSettings.findUnique({
    where: { userId },
    select: {
      meridianAccountNumberEncrypted: true,
      meridianAccountNumberLast4: true,
      meridianRecipientName: true,
    },
  });
  return {
    destination: settings?.meridianAccountNumberEncrypted ? "MERIDIAN" : "PLAYER",
    accountNumberEncrypted: settings?.meridianAccountNumberEncrypted ?? null,
    last4: settings?.meridianAccountNumberLast4 ?? null,
    recipientName: settings?.meridianRecipientName ?? null,
  };
}
