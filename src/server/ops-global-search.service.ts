import type { GlobalSearchResult } from "@/lib/internal/ops-types";
import { formatRobinhoodUserHandle } from "@/lib/auth/user-display";
import { prisma } from "@/server/db";
import { requireRobinhoodAdmin } from "@/server/permissions.service";

/** Search only Redmont Market Access people, portfolios, orders, and fictional crypto markets. */
export async function globalOpsSearch(query: string, limit = 30): Promise<GlobalSearchResult[]> {
  await requireRobinhoodAdmin();
  const q = query.trim();
  if (q.length < 2) return [];

  const take = Math.min(12, Math.max(3, Math.ceil(Math.min(limit, 30) / 4)));
  const contains = { contains: q, mode: "insensitive" as const };
  const idContains = q.length >= 8 ? { contains: q } : undefined;

  const [users, portfolios, orders, cryptoAssets] = await Promise.all([
    prisma.user.findMany({
      where: {
        OR: [
          { discordUsername: contains },
          { minecraftUsername: contains },
          { discordId: { contains: q } },
          ...(idContains ? [{ id: idContains }] : []),
        ],
      },
      select: {
        id: true,
        discordId: true,
        discordUsername: true,
        minecraftUsername: true,
        accountStatus: true,
        lastLoginAt: true,
      },
      take,
      orderBy: { lastLoginAt: "desc" },
    }),
    prisma.terminalPortfolio.findMany({
      where: {
        OR: [
          { name: contains },
          ...(idContains ? [{ id: idContains }] : []),
          { ownerUser: { is: { discordUsername: contains } } },
          { ownerUser: { is: { minecraftUsername: contains } } },
        ],
      },
      include: {
        ownerUser: { select: { discordUsername: true, minecraftUsername: true } },
      },
      take,
      orderBy: { updatedAt: "desc" },
    }),
    prisma.terminalOrder.findMany({
      where: {
        OR: [
          { symbol: contains },
          ...(idContains ? [{ id: idContains }] : []),
          { portfolio: { is: { name: contains } } },
          { portfolio: { is: { ownerUser: { is: { discordUsername: contains } } } } },
          { portfolio: { is: { ownerUser: { is: { minecraftUsername: contains } } } } },
        ],
      },
      include: {
        portfolio: {
          select: {
            name: true,
            ownerUser: { select: { discordUsername: true, minecraftUsername: true } },
          },
        },
      },
      take,
      orderBy: { submittedAt: "desc" },
    }),
    prisma.terminalCryptoAsset.findMany({
      where: { OR: [{ symbol: contains }, { displayName: contains }] },
      select: { id: true, symbol: true, displayName: true, status: true },
      take,
      orderBy: { symbol: "asc" },
    }),
  ]);

  const results: GlobalSearchResult[] = [
    ...users.map((user) => ({
      id: user.id,
      type: "user" as const,
      label: formatRobinhoodUserHandle(user),
      sublabel: [user.minecraftUsername, user.accountStatus.toLowerCase(), "Investor"]
        .filter(Boolean)
        .join(" · "),
      href: `/internal/terminal/portfolios?ownerUserId=${encodeURIComponent(user.id)}`,
      status: user.accountStatus.toLowerCase(),
      date: user.lastLoginAt.toISOString().slice(0, 10),
    })),
    ...portfolios.map((portfolio) => ({
      id: portfolio.id,
      type: "terminal_portfolio" as const,
      label: portfolio.name,
      sublabel: `${portfolio.ownerUser ? formatRobinhoodUserHandle(portfolio.ownerUser) : "Investor"} · ${portfolio.status.toLowerCase()}`,
      href: `/internal/terminal/portfolios/${encodeURIComponent(portfolio.id)}?tab=overview`,
      status: portfolio.status.toLowerCase(),
      date: portfolio.updatedAt.toISOString().slice(0, 10),
    })),
    ...orders.map((order) => ({
      id: order.id,
      type: "terminal_order" as const,
      label: `${order.symbol} ${order.side.toLowerCase()}`,
      sublabel: `${order.portfolio.name} · ${order.status.toLowerCase()} · ${order.orderType.toLowerCase()}`,
      href: `/internal/terminal/orders/${encodeURIComponent(order.id)}`,
      status: order.status.toLowerCase(),
      date: order.submittedAt.toISOString().slice(0, 10),
    })),
    ...cryptoAssets.map((asset) => ({
      id: asset.id,
      type: "terminal_crypto_market" as const,
      label: asset.symbol,
      sublabel: `${asset.displayName} · Crypto market · ${asset.status.toLowerCase()}`,
      href: `/internal/terminal/crypto/${encodeURIComponent(asset.symbol)}`,
      status: asset.status.toLowerCase(),
    })),
  ];

  const needle = q.toLowerCase();
  results.sort((a, b) => {
    const exactA = a.label.toLowerCase() === needle || a.id.toLowerCase() === needle ? 0 : 1;
    const exactB = b.label.toLowerCase() === needle || b.id.toLowerCase() === needle ? 0 : 1;
    return exactA - exactB || a.label.localeCompare(b.label);
  });
  return results.slice(0, Math.max(1, Math.min(limit, 30)));
}
