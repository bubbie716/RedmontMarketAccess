import { Prisma } from "@prisma/client";
import type {
  CancelOrderResult,
  ExternalTseOrderSnapshot,
  OrderPreviewInput,
  OrderRecord,
  SubmitOrderResult,
  TseMarketClient,
} from "@/lib/terminal/types";
import { estimateTerminalTradingFee } from "@/lib/terminal/trading-fees";
import { serializeMoney, serializePrice, serializeQuantity } from "@/lib/terminal/terminal-decimal";
import {
  isTseDailyMaintenanceWindow,
  TSE_DAILY_MAINTENANCE_MESSAGE,
} from "@/lib/terminal/trading-hours";

type LocalOrderRow = {
  id: string;
  portfolioId: string;
  symbol: string;
  instrumentKind: "STOCK" | "BOND" | "FUTURES";
  side: "BUY" | "SELL";
  orderType: "MARKET" | "LIMIT";
  status: "OPEN" | "FILLED" | "CANCELLED" | "REJECTED" | "PARTIAL";
  quantity: Prisma.Decimal;
  filledQuantity: Prisma.Decimal;
  limitPrice: Prisma.Decimal | null;
  averageFillPrice: Prisma.Decimal | null;
  estimatedValue: Prisma.Decimal | null;
  futuresId: string | null;
  contractSize: Prisma.Decimal | null;
  externalTseOrderId: string | null;
  clientKey: string | null;
  createdByUserId: string;
  submittedAt: Date;
};

const syncThrottle = new Map<string, number>();
const OPEN_STATUS = ["OPEN", "PARTIAL"] as const;

async function requirePrisma() {
  const { isDatabaseConfigured, prisma } = await import("@/server/db");
  if (!isDatabaseConfigured()) throw new Error("Terminal database is unavailable.");
  return prisma;
}

function toMoney(value: Prisma.Decimal | number | string): Prisma.Decimal {
  return new Prisma.Decimal(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

function externalStatus(status: ExternalTseOrderSnapshot["status"]): LocalOrderRow["status"] {
  switch (status) {
    case "filled": return "FILLED";
    case "partial": return "PARTIAL";
    case "cancelled": return "CANCELLED";
    case "rejected": return "REJECTED";
    default: return "OPEN";
  }
}

function localStatus(status: LocalOrderRow["status"]): OrderRecord["status"] {
  return status.toLowerCase() as OrderRecord["status"];
}

async function getLocalOrderRecord(portfolioId: string, orderId: string): Promise<OrderRecord | null> {
  const { listLocalOrders } = await import("@/lib/terminal/terminal-local.service");
  return (await listLocalOrders(portfolioId)).find((order) => order.id === orderId) ?? null;
}

function sameRequest(row: LocalOrderRow, input: OrderPreviewInput): boolean {
  return row.symbol === input.symbol.trim().toUpperCase()
    && row.instrumentKind === (input.instrumentKind === "FUTURES" ? "FUTURES" : input.instrumentKind === "BOND" ? "BOND" : "STOCK")
    && row.side === input.side.toUpperCase()
    && row.orderType === input.type.toUpperCase()
    && row.quantity.equals(input.quantity)
    && (row.limitPrice?.toNumber() ?? null) === (input.limitPrice ?? null);
}

async function reserveOrder(input: {
  userId: string;
  order: OrderPreviewInput;
  clientKey: string;
  estimatedValue: number;
  reserveAmount: number;
  futuresId?: string;
  contractSize?: number;
}): Promise<{ orderId: string; existing: boolean }> {
  const prisma = await requirePrisma();
  const amount = toMoney(input.reserveAmount);
  const instrumentKind = input.order.instrumentKind === "FUTURES"
    ? "FUTURES"
    : input.order.instrumentKind === "BOND" ? "BOND" : "STOCK";

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "TerminalPortfolio" WHERE "id" = ${input.order.portfolioId} FOR UPDATE`;
    const portfolio = await tx.terminalPortfolio.findUnique({ where: { id: input.order.portfolioId } });
    if (!portfolio || portfolio.ownerUserId !== input.userId || portfolio.status !== "ACTIVE") {
      throw new Error("PORTFOLIO_UNAVAILABLE");
    }

    const existing = await tx.terminalOrder.findUnique({
      where: { portfolioId_clientKey: { portfolioId: input.order.portfolioId, clientKey: input.clientKey } },
    });
    if (existing) {
      if (!sameRequest(existing as LocalOrderRow, input.order)) throw new Error("ORDER_REQUEST_ID_REUSED");
      return { orderId: existing.id, existing: true };
    }

    const createdAt = new Date();
    if (input.order.side === "sell" && instrumentKind !== "FUTURES") {
      await tx.$queryRaw`SELECT "id" FROM "TerminalPosition" WHERE "portfolioId" = ${input.order.portfolioId} AND "symbol" = ${input.order.symbol.trim().toUpperCase()} AND "instrumentKind" = ${instrumentKind}::"TerminalInstrumentKind" FOR UPDATE`;
    }
    const position = input.order.side === "sell" && instrumentKind !== "FUTURES"
      ? await tx.terminalPosition.findUnique({
          where: { portfolioId_symbol_instrumentKind: { portfolioId: input.order.portfolioId, symbol: input.order.symbol.trim().toUpperCase(), instrumentKind } },
        })
      : null;

    if (input.order.side === "sell" && instrumentKind !== "FUTURES") {
      const openSellOrders = await tx.terminalOrder.findMany({
        where: {
          portfolioId: input.order.portfolioId,
          symbol: input.order.symbol.trim().toUpperCase(),
          instrumentKind,
          side: "SELL",
          status: { in: [...OPEN_STATUS] },
        },
        select: { quantity: true, filledQuantity: true },
      });
      const committed = openSellOrders.reduce(
        (sum, order) => sum.plus(order.quantity.minus(order.filledQuantity)),
        new Prisma.Decimal(0),
      );
      const available = (position?.quantity ?? new Prisma.Decimal(0)).minus(committed);
      if (available.lessThan(input.order.quantity)) throw new Error("INSUFFICIENT_SHARES");
    }

    const order = await tx.terminalOrder.create({
      data: {
        portfolioId: input.order.portfolioId,
        symbol: input.order.symbol.trim().toUpperCase(),
        instrumentKind,
        executionVenue: "TSE",
        side: input.order.side.toUpperCase() as "BUY" | "SELL",
        orderType: input.order.type.toUpperCase() as "MARKET" | "LIMIT",
        status: "OPEN",
        quantity: input.order.quantity,
        limitPrice: input.order.type === "limit" && input.order.limitPrice != null ? input.order.limitPrice : null,
        estimatedValue: toMoney(input.estimatedValue),
        ...(instrumentKind === "FUTURES" ? {
          futuresId: input.futuresId,
          contractSize: input.contractSize,
        } : {}),
        clientKey: input.clientKey,
        createdByUserId: input.userId,
        source: "TERMINAL",
        submittedAt: createdAt,
      },
    });

    if (input.order.side === "buy" || instrumentKind === "FUTURES") {
      await tx.terminalPortfolioCashAccount.upsert({
        where: { portfolioId: input.order.portfolioId },
        create: { portfolioId: input.order.portfolioId, availableCash: 0, reservedCash: 0 },
        update: {},
      });
      await tx.$queryRaw`SELECT "id" FROM "TerminalPortfolioCashAccount" WHERE "portfolioId" = ${input.order.portfolioId} FOR UPDATE`;
      const cash = await tx.terminalPortfolioCashAccount.findUniqueOrThrow({ where: { portfolioId: input.order.portfolioId } });
      if (cash.availableCash.lessThan(amount)) throw new Error("INSUFFICIENT_CASH");
      const changed = await tx.terminalPortfolioCashAccount.updateMany({
        where: { id: cash.id, availableCash: { gte: amount } },
        data: {
          availableCash: { decrement: amount },
          reservedCash: { increment: amount },
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw new Error("INSUFFICIENT_CASH");
      const after = await tx.terminalPortfolioCashAccount.findUniqueOrThrow({ where: { id: cash.id } });
      await tx.terminalCashLedgerEntry.create({
        data: {
          portfolioId: input.order.portfolioId,
          cashAccountId: cash.id,
          amount: amount.neg(),
          availableCashAfter: after.availableCash,
          reservedCashAfter: after.reservedCash,
          kind: "RESERVE",
          status: "PENDING",
          description: instrumentKind === "FUTURES"
            ? `Reserved $${amount.toFixed(2)} full notional collateral and fees for ${input.order.symbol.toUpperCase()} futures order`
            : `Reserved $${amount.toFixed(2)} for ${input.order.symbol.toUpperCase()} buy order`,
          relatedOrderId: order.id,
          idempotencyKey: `stock-order-reserve:${order.id}`,
          actorUserId: input.userId,
          source: instrumentKind === "FUTURES" ? "terminal_futures" : "terminal_stock",
        },
      });
    }

    return { orderId: order.id, existing: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

function reservationRemaining(
  reserveEntry: { amount: Prisma.Decimal } | null,
  fills: { quantity: Prisma.Decimal; price: Prisma.Decimal; fee: Prisma.Decimal; futuresMarginAdded?: Prisma.Decimal }[],
  releases: { amount: Prisma.Decimal }[],
  instrumentKind: "STOCK" | "BOND" | "FUTURES" = "STOCK",
): Prisma.Decimal {
  if (!reserveEntry) return new Prisma.Decimal(0);
  const initial = reserveEntry.amount.abs();
  const used = fills.reduce((sum, fill) => sum.plus(
    instrumentKind === "FUTURES"
      ? (fill.futuresMarginAdded ?? new Prisma.Decimal(0)).plus(fill.fee)
      : fill.quantity.mul(fill.price).plus(fill.fee),
  ), new Prisma.Decimal(0));
  const released = releases.reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0));
  return Prisma.Decimal.max(new Prisma.Decimal(0), initial.minus(used).minus(released));
}

async function otherReservedCashClaims(
  tx: Prisma.TransactionClient,
  portfolioId: string,
  options: { excludeOrderId?: string; excludePositionId?: string } = {},
): Promise<Prisma.Decimal> {
  const [positions, withdrawals, orders] = await Promise.all([
    tx.terminalPosition.aggregate({
      where: {
        portfolioId,
        instrumentKind: "FUTURES",
        ...(options.excludePositionId ? { id: { not: options.excludePositionId } } : {}),
      },
      _sum: { reservedMargin: true },
    }),
    tx.terminalWithdrawalRequest.aggregate({
      where: { portfolioId, status: "PENDING" },
      _sum: { amount: true },
    }),
    tx.terminalOrder.findMany({
      where: {
        portfolioId,
        status: { in: [...OPEN_STATUS] },
        ...(options.excludeOrderId ? { id: { not: options.excludeOrderId } } : {}),
        OR: [{ side: "BUY" }, { instrumentKind: "FUTURES" }],
      },
      include: {
        fills: { select: { quantity: true, price: true, fee: true, futuresMarginAdded: true } },
        cashLedger: {
          where: { kind: { in: ["RESERVE", "RELEASE_RESERVE"] } },
          select: { amount: true, kind: true, status: true, idempotencyKey: true },
        },
      },
    }),
  ]);

  let claims = positions._sum.reservedMargin ?? new Prisma.Decimal(0);
  claims = claims.plus(withdrawals._sum.amount ?? new Prisma.Decimal(0));
  for (const order of orders) {
    const reserve = order.cashLedger.find((entry) =>
      entry.idempotencyKey === `stock-order-reserve:${order.id}` && entry.status === "PENDING",
    );
    if (!reserve) continue;
    const releases = order.cashLedger.filter((entry) => entry.kind === "RELEASE_RESERVE" && entry.status === "POSTED");
    claims = claims.plus(reservationRemaining(
      reserve,
      order.fills,
      releases,
      order.instrumentKind as "STOCK" | "BOND" | "FUTURES",
    ));
  }
  return claims;
}

async function releaseOrderReserve(
  tx: Prisma.TransactionClient,
  order: { id: string; portfolioId: string; symbol: string; status: string; createdByUserId: string; instrumentKind?: "STOCK" | "BOND" | "FUTURES" },
  finalStatus: "CANCELLED" | "REJECTED" | "FILLED",
  description: string,
): Promise<void> {
  if (order.status !== "OPEN" && order.status !== "PARTIAL") return;
  await tx.$queryRaw`SELECT "id" FROM "TerminalPortfolioCashAccount" WHERE "portfolioId" = ${order.portfolioId} FOR UPDATE`;
  const cash = await tx.terminalPortfolioCashAccount.findUnique({ where: { portfolioId: order.portfolioId } });
  if (!cash) throw new Error("ORDER_CASH_ACCOUNT_MISSING");
  const reserveEntry = await tx.terminalCashLedgerEntry.findUnique({
    where: { portfolioId_idempotencyKey: { portfolioId: order.portfolioId, idempotencyKey: `stock-order-reserve:${order.id}` } },
    select: { amount: true },
  });
  const fills = await tx.terminalOrderFill.findMany({ where: { orderId: order.id }, select: { quantity: true, price: true, fee: true, futuresMarginAdded: true } });
  const release = await tx.terminalCashLedgerEntry.findUnique({
    where: { portfolioId_idempotencyKey: { portfolioId: order.portfolioId, idempotencyKey: `stock-order-release:${order.id}` } },
    select: { amount: true },
  });
  const remaining = reservationRemaining(
    reserveEntry,
    fills,
    release ? [release] : [],
    order.instrumentKind ?? "STOCK",
  );
  if (remaining.greaterThan(0)) {
    const otherClaims = await otherReservedCashClaims(tx, order.portfolioId, { excludeOrderId: order.id });
    const availableToRelease = Prisma.Decimal.max(new Prisma.Decimal(0), cash.reservedCash.minus(otherClaims));
    const releaseAmount = Prisma.Decimal.min(remaining, availableToRelease);
    if (releaseAmount.greaterThan(0)) {
      const changed = await tx.terminalPortfolioCashAccount.updateMany({
        where: { id: cash.id, reservedCash: { gte: otherClaims.plus(releaseAmount) } },
        data: {
          availableCash: { increment: releaseAmount },
          reservedCash: { decrement: releaseAmount },
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw new Error("ORDER_RESERVE_INCONSISTENT");
      const after = await tx.terminalPortfolioCashAccount.findUniqueOrThrow({ where: { id: cash.id } });
      await tx.terminalCashLedgerEntry.create({
        data: {
          portfolioId: order.portfolioId,
          cashAccountId: cash.id,
          amount: releaseAmount,
          availableCashAfter: after.availableCash,
          reservedCashAfter: after.reservedCash,
          kind: "RELEASE_RESERVE",
          status: "POSTED",
          description,
          relatedOrderId: order.id,
          idempotencyKey: `stock-order-release:${order.id}`,
          actorUserId: order.createdByUserId,
          source: order.instrumentKind === "FUTURES" ? "terminal_futures" : "terminal_stock",
        },
      });
    }
  }
  await tx.terminalCashLedgerEntry.updateMany({
    where: {
      portfolioId: order.portfolioId,
      idempotencyKey: `stock-order-reserve:${order.id}`,
      status: "PENDING",
    },
    data: { status: "VOIDED" },
  });
  await tx.terminalOrder.update({ where: { id: order.id }, data: { status: finalStatus, completedAt: new Date() } });
}

async function logFill(input: {
  userId: string;
  orderId: string;
  portfolioId: string;
  symbol: string;
  instrumentKind: "STOCK" | "BOND" | "FUTURES";
  side: "BUY" | "SELL";
  quantity: number;
  filledQuantity: number;
  orderQuantity: number;
  price: number;
  fee: number;
  status: LocalOrderRow["status"];
}): Promise<void> {
  try {
    const prisma = await requirePrisma();
    const user = await prisma.user.findUnique({ where: { id: input.userId }, select: { discordId: true } });
    if (!user) return;
    const { writeAuditLog } = await import("@/server/audit.service");
    const fullyFilled = input.status === "FILLED";
    await writeAuditLog({
      actorUserId: input.userId,
      actorDiscordId: user.discordId,
      targetUserId: input.userId,
      action: fullyFilled ? "TERMINAL_ORDER_FILLED" : "TERMINAL_ORDER_PARTIALLY_FILLED",
      entityType: "USER",
      entityId: input.orderId,
      description:
        (fullyFilled ? "Filled" : "Partially filled") +
        " " + input.side.toLowerCase() +
        " " + (input.instrumentKind === "FUTURES" ? "futures" : input.instrumentKind === "BOND" ? "bond" : "stock") +
        " order to " + input.filledQuantity + "/" + input.orderQuantity +
        " " + input.symbol + " (" + input.quantity + " filled in this update)",
      metadata: {
        source: "CUSTOMER_APP",
        severity: "action",
        outcome: "SUCCEEDED",
        portfolioId: input.portfolioId,
        orderId: input.orderId,
        symbol: input.symbol,
        instrumentKind: input.instrumentKind,
        side: input.side,
        quantity: input.quantity,
        filledQuantity: input.filledQuantity,
        orderQuantity: input.orderQuantity,
        price: input.price,
        fee: input.fee,
        status: input.status,
      },
    });
  } catch (error) {
    console.error("[audit] stock order fill could not be recorded", error);
  }
}

async function applyFuturesFill(input: {
  tx: Prisma.TransactionClient;
  order: {
    id: string;
    portfolioId: string;
    symbol: string;
    createdByUserId: string;
    side: "BUY" | "SELL";
    contractSize: Prisma.Decimal | null;
  };
  quantity: Prisma.Decimal;
  price: Prisma.Decimal;
  fee: Prisma.Decimal;
  idempotencyKey: string;
  executedAt: Date;
}): Promise<{ quantity: number; price: number; fee: number }> {
  const { tx, order, quantity, price, fee, idempotencyKey, executedAt } = input;
  const contractSize = order.contractSize;
  if (!contractSize || !contractSize.greaterThan(0)) throw new Error("FUTURES_CONTRACT_SIZE_MISSING");
  const positionKey = { portfolioId: order.portfolioId, symbol: order.symbol, instrumentKind: "FUTURES" as const };
  await tx.$queryRaw`SELECT "id" FROM "TerminalPosition" WHERE "portfolioId" = ${order.portfolioId} AND "symbol" = ${order.symbol} AND "instrumentKind" = 'FUTURES'::"TerminalInstrumentKind" FOR UPDATE`;
  let position = await tx.terminalPosition.findUnique({ where: { portfolioId_symbol_instrumentKind: positionKey } });
  if (!position) {
    position = await tx.terminalPosition.create({
      data: { ...positionKey, quantity: 0, averageCost: 0, realizedGainLoss: 0, contractSize, reservedMargin: 0 },
    });
  }

  const currentQuantity = position.quantity;
  const direction = order.side === "BUY" ? new Prisma.Decimal(1) : new Prisma.Decimal(-1);
  const signedDelta = quantity.mul(direction);
  const nextQuantity = currentQuantity.plus(signedDelta);
  const currentMagnitude = currentQuantity.abs();
  const closedQuantity = currentQuantity.mul(signedDelta).lessThan(0)
    ? Prisma.Decimal.min(currentMagnitude, quantity)
    : new Prisma.Decimal(0);
  const openedQuantity = quantity.minus(closedQuantity);
  const marginReleased = currentMagnitude.greaterThan(0) && closedQuantity.greaterThan(0)
    ? toMoney(position.reservedMargin.mul(closedQuantity).div(currentMagnitude))
    : new Prisma.Decimal(0);
  const marginAdded = toMoney(openedQuantity.mul(price).mul(contractSize));
  const realizedPnl = closedQuantity.greaterThan(0)
    ? toMoney(closedQuantity.mul(price.minus(position.averageCost))
      .mul(currentQuantity.greaterThan(0) ? 1 : -1)
      .mul(contractSize))
    : new Prisma.Decimal(0);

  let nextAverage = position.averageCost;
  if (nextQuantity.equals(0)) {
    nextAverage = new Prisma.Decimal(0);
  } else if (currentQuantity.equals(0) || openedQuantity.greaterThan(0) && closedQuantity.equals(0)) {
    nextAverage = currentMagnitude.mul(position.averageCost)
      .plus(openedQuantity.mul(price))
      .div(nextQuantity.abs());
  } else if (openedQuantity.greaterThan(0)) {
    nextAverage = price;
  }

  await tx.$queryRaw`SELECT "id" FROM "TerminalPortfolioCashAccount" WHERE "portfolioId" = ${order.portfolioId} FOR UPDATE`;
  const cash = await tx.terminalPortfolioCashAccount.findUnique({ where: { portfolioId: order.portfolioId } });
  if (!cash) throw new Error("ORDER_CASH_ACCOUNT_MISSING");

  const [reserveEntry, orderFills, releases, otherClaims] = await Promise.all([
    tx.terminalCashLedgerEntry.findUnique({
      where: { portfolioId_idempotencyKey: { portfolioId: order.portfolioId, idempotencyKey: `stock-order-reserve:${order.id}` } },
      select: { amount: true },
    }),
    tx.terminalOrderFill.findMany({
      where: { orderId: order.id },
      select: { quantity: true, price: true, fee: true, futuresMarginAdded: true },
    }),
    tx.terminalCashLedgerEntry.findMany({
      where: { relatedOrderId: order.id, kind: "RELEASE_RESERVE", status: "POSTED" },
      select: { amount: true },
    }),
    otherReservedCashClaims(tx, order.portfolioId, { excludeOrderId: order.id, excludePositionId: position.id }),
  ]);
  const orderReserveRemaining = reservationRemaining(reserveEntry, orderFills, releases, "FUTURES");
  const currentClaims = position.reservedMargin.plus(orderReserveRemaining);
  const protectedFloor = otherClaims.plus(currentClaims);
  if (cash.reservedCash.lessThan(protectedFloor)) throw new Error("FUTURES_COLLATERAL_INCONSISTENT");

  const reservedDebit = marginReleased.plus(fee);
  const orderDebit = marginAdded.plus(fee);
  const orderReserveShortfall = Prisma.Decimal.max(new Prisma.Decimal(0), orderDebit.minus(orderReserveRemaining));
  const availableDelta = marginReleased.plus(realizedPnl).minus(orderReserveShortfall);
  const reserveDelta = orderReserveShortfall.minus(reservedDebit);
  const cashChanged = await tx.terminalPortfolioCashAccount.updateMany({
    where: {
      id: cash.id,
      reservedCash: { gte: protectedFloor },
      ...(availableDelta.lessThan(0) ? { availableCash: { gte: availableDelta.abs() } } : {}),
    },
    data: {
      reservedCash: reserveDelta.greaterThanOrEqualTo(0)
        ? { increment: reserveDelta }
        : { decrement: reserveDelta.abs() },
      availableCash: { increment: availableDelta },
      version: { increment: 1 },
    },
  });
  if (cashChanged.count !== 1) throw new Error("FUTURES_COLLATERAL_INCONSISTENT");
  const after = await tx.terminalPortfolioCashAccount.findUniqueOrThrow({ where: { id: cash.id } });
  const cashAfter = after.availableCash.plus(after.reservedCash);
  const feeInclusiveRealized = realizedPnl.minus(fee);

  await tx.terminalPosition.update({
    where: { id: position.id },
    data: {
      quantity: nextQuantity,
      averageCost: nextAverage.toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP),
      contractSize,
      reservedMargin: position.reservedMargin.minus(marginReleased).plus(marginAdded),
      realizedGainLoss: { increment: feeInclusiveRealized },
    },
  });
  await tx.terminalOrderFill.create({
    data: {
      orderId: order.id,
      quantity,
      price,
      fee,
      futuresMarginAdded: marginAdded,
      idempotencyKey,
      executedAt,
    },
  });

  if (marginAdded.greaterThan(0)) {
    await tx.terminalCashLedgerEntry.create({
      data: {
        portfolioId: order.portfolioId,
        cashAccountId: cash.id,
        amount: marginAdded.neg(),
        availableCashAfter: after.availableCash,
        reservedCashAfter: after.reservedCash,
        kind: "RESERVE",
        status: "POSTED",
        description: `Held full notional collateral for ${order.symbol} futures position`,
        relatedOrderId: order.id,
        idempotencyKey: `futures-margin-lock:${order.id}:${idempotencyKey}`,
        actorUserId: order.createdByUserId,
        source: "terminal_futures",
      },
    });
  }
  if (marginReleased.greaterThan(0)) {
    await tx.terminalCashLedgerEntry.create({
      data: {
        portfolioId: order.portfolioId,
        cashAccountId: cash.id,
        amount: marginReleased,
        availableCashAfter: after.availableCash,
        reservedCashAfter: after.reservedCash,
        kind: "RELEASE_RESERVE",
        status: "POSTED",
        description: `Released collateral from closed ${order.symbol} futures contracts`,
        relatedOrderId: order.id,
        idempotencyKey: `futures-margin-release:${order.id}:${idempotencyKey}`,
        actorUserId: order.createdByUserId,
        source: "terminal_futures",
      },
    });
  }
  if (!realizedPnl.equals(0)) {
    await tx.terminalCashLedgerEntry.create({
      data: {
        portfolioId: order.portfolioId,
        cashAccountId: cash.id,
        amount: realizedPnl,
        availableCashAfter: after.availableCash,
        reservedCashAfter: after.reservedCash,
        kind: "REALIZED_GAIN_LOSS",
        status: "POSTED",
        description: `Futures mark-to-market settlement for ${order.symbol}`,
        relatedOrderId: order.id,
        idempotencyKey: `futures-realized:${order.id}:${idempotencyKey}`,
        actorUserId: order.createdByUserId,
        source: "terminal_futures",
      },
    });
  }
  if (fee.greaterThan(0)) {
    await tx.terminalCashLedgerEntry.create({
      data: {
        portfolioId: order.portfolioId,
        cashAccountId: cash.id,
        amount: fee.neg(),
        availableCashAfter: after.availableCash,
        reservedCashAfter: after.reservedCash,
        kind: "TRADING_FEE",
        status: "POSTED",
        description: `RMA trading fee for ${order.symbol} futures order`,
        relatedOrderId: order.id,
        idempotencyKey: `futures-fee:${order.id}:${idempotencyKey}`,
        actorUserId: order.createdByUserId,
        source: "terminal_futures",
      },
    });
  }
  const positionDescription = closedQuantity.equals(0)
    ? `Opened or increased ${order.side === "BUY" ? "long" : "short"} position in ${order.symbol}`
    : openedQuantity.equals(0)
      ? `Closed ${closedQuantity.toFixed(0)} ${currentQuantity.greaterThan(0) ? "long" : "short"} ${order.symbol} contracts`
      : `Closed and reversed position in ${order.symbol}`;
  await tx.terminalPortfolioActivity.create({
    data: {
      portfolioId: order.portfolioId,
      kind: order.side === "BUY" ? "BUY_FILL" : "SELL_FILL",
      occurredAt: executedAt,
      amount: realizedPnl,
      symbol: order.symbol,
      quantity,
      price,
      orderId: order.id,
      description: `${positionDescription} · ${quantity.toFixed(0)} contracts`,
      cashAfter,
    },
  });
  if (fee.greaterThan(0)) {
    await tx.terminalPortfolioActivity.create({
      data: {
        portfolioId: order.portfolioId,
        kind: "TRADING_FEE",
        occurredAt: executedAt,
        amount: fee.neg(),
        symbol: order.symbol,
        orderId: order.id,
        description: `RMA trading fee · ${order.symbol}`,
        cashAfter,
      },
    });
  }
  return {
    quantity: serializeQuantity(quantity),
    price: serializePrice(price) ?? 0,
    fee: serializeMoney(fee),
  };
}

async function applyExternalSnapshot(
  orderId: string,
  snapshot: ExternalTseOrderSnapshot,
): Promise<{ orderId: string; portfolioId: string; newFill: null | { quantity: number; price: number; fee: number }; row: LocalOrderRow | null }> {
  const prisma = await requirePrisma();
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "TerminalOrder" WHERE "id" = ${orderId} FOR UPDATE`;
    const order = await tx.terminalOrder.findUnique({
      where: { id: orderId },
      include: { fills: { orderBy: { executedAt: "asc" } } },
    });
    if (!order || !["STOCK", "BOND", "FUTURES"].includes(order.instrumentKind) || order.executionVenue !== "TSE") {
      return { portfolioId: "", newFill: null, row: null };
    }
    const row = order as unknown as LocalOrderRow;
    if (row.status !== "OPEN" && row.status !== "PARTIAL") {
      return { portfolioId: row.portfolioId, newFill: null, row };
    }
    if (
      snapshot.filledQuantity == null
      && (snapshot.status === "filled" || snapshot.status === "partial" || snapshot.status === "cancelled")
    ) {
      return { portfolioId: row.portfolioId, newFill: null, row };
    }

    const priorFilled = order.filledQuantity;
    const remoteFilled = snapshot.filledQuantity == null
      ? priorFilled
      : new Prisma.Decimal(snapshot.filledQuantity);
    if (remoteFilled.lessThan(priorFilled) || remoteFilled.greaterThan(order.quantity)) {
      return { portfolioId: row.portfolioId, newFill: null, row };
    }

    let fillSummary: null | { quantity: number; price: number; fee: number } = null;
    if (remoteFilled.greaterThan(priorFilled)) {
      if (snapshot.averageFillPrice == null || snapshot.averageFillPrice <= 0) {
        return { portfolioId: row.portfolioId, newFill: null, row };
      }
      const isFutures = order.instrumentKind === "FUTURES";
      const contractSize = isFutures ? order.contractSize ?? new Prisma.Decimal(1) : new Prisma.Decimal(1);
      const previousGross = order.fills.reduce(
        (sum, fill) => sum.plus(fill.quantity.mul(fill.price).mul(contractSize)),
        new Prisma.Decimal(0),
      );
      const cumulativeGross = remoteFilled.mul(snapshot.averageFillPrice).mul(contractSize);
      const quantity = remoteFilled.minus(priorFilled);
      const gross = cumulativeGross.minus(previousGross).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      if (gross.lessThanOrEqualTo(0)) return { portfolioId: row.portfolioId, newFill: null, row };

      const previousFees = order.fills.reduce((sum, fill) => sum.plus(fill.fee), new Prisma.Decimal(0));
      const totalFee = toMoney(estimateTerminalTradingFee(cumulativeGross.toNumber()));
      const fee = Prisma.Decimal.max(new Prisma.Decimal(0), totalFee.minus(previousFees));
      const fillPrice = gross.div(quantity.mul(contractSize));
      const cumulativeKey = remoteFilled.toFixed(8);
      const existingFill = await tx.terminalOrderFill.findUnique({
        where: { orderId_idempotencyKey: { orderId, idempotencyKey: `tse-cumulative:${cumulativeKey}` } },
        select: { id: true },
      });
      if (!existingFill) {
        const now = snapshot.updatedAt ? new Date(snapshot.updatedAt) : new Date();
        if (isFutures) {
          fillSummary = await applyFuturesFill({
            tx,
            order: {
              id: order.id,
              portfolioId: order.portfolioId,
              symbol: order.symbol,
              createdByUserId: order.createdByUserId,
              side: order.side,
              contractSize,
            },
            quantity,
            price: fillPrice,
            fee,
            idempotencyKey: `tse-cumulative:${cumulativeKey}`,
            executedAt: now,
          });
        } else {
          const positionKey = { portfolioId: order.portfolioId, symbol: order.symbol, instrumentKind: order.instrumentKind };
          await tx.$queryRaw`SELECT "id" FROM "TerminalPosition" WHERE "portfolioId" = ${order.portfolioId} AND "symbol" = ${order.symbol} AND "instrumentKind" = ${order.instrumentKind}::"TerminalInstrumentKind" FOR UPDATE`;
          let position = await tx.terminalPosition.findUnique({ where: { portfolioId_symbol_instrumentKind: positionKey } });
          if (!position) {
            position = await tx.terminalPosition.create({ data: { ...positionKey, quantity: 0, averageCost: 0, realizedGainLoss: 0 } });
          }
          const currentQuantity = position.quantity;
          const currentAverage = position.averageCost;
          let nextQuantity: Prisma.Decimal;
          let nextAverage = currentAverage;
          let realized = new Prisma.Decimal(0);

          if (order.side === "BUY") {
            nextQuantity = currentQuantity.plus(quantity);
            nextAverage = currentQuantity.mul(currentAverage)
              .plus(gross)
              .plus(fee)
              .div(nextQuantity);
          } else {
            if (currentQuantity.lessThan(quantity)) throw new Error("STOCK_POSITION_RECONCILIATION_REQUIRED");
            nextQuantity = currentQuantity.minus(quantity);
            realized = gross.minus(fee).minus(currentAverage.mul(quantity)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
            nextAverage = nextQuantity.equals(0) ? new Prisma.Decimal(0) : currentAverage;
          }

          let cashAfter: Prisma.Decimal | null = null;
          if (order.side === "BUY") {
            await tx.$queryRaw`SELECT "id" FROM "TerminalPortfolioCashAccount" WHERE "portfolioId" = ${order.portfolioId} FOR UPDATE`;
            const cash = await tx.terminalPortfolioCashAccount.findUnique({ where: { portfolioId: order.portfolioId } });
            if (!cash) throw new Error("ORDER_CASH_ACCOUNT_MISSING");
            const totalDebit = gross.plus(fee);
            const reserveEntry = await tx.terminalCashLedgerEntry.findUnique({
              where: { portfolioId_idempotencyKey: { portfolioId: order.portfolioId, idempotencyKey: `stock-order-reserve:${order.id}` } },
              select: { amount: true },
            });
            const priorReleases = await tx.terminalCashLedgerEntry.findMany({
              where: { relatedOrderId: order.id, kind: "RELEASE_RESERVE", status: "POSTED" },
              select: { amount: true },
            });
            const held = reservationRemaining(
              reserveEntry,
              order.fills.map((fill) => ({ quantity: fill.quantity, price: fill.price, fee: fill.fee })),
              priorReleases,
            );
            const otherClaims = await otherReservedCashClaims(tx, order.portfolioId, { excludeOrderId: order.id });
            const availableOrderReserve = Prisma.Decimal.max(new Prisma.Decimal(0), cash.reservedCash.minus(otherClaims));
            const fromReserve = Prisma.Decimal.min(held, totalDebit, availableOrderReserve);
            const additional = totalDebit.minus(fromReserve);
            const cashChanged = await tx.terminalPortfolioCashAccount.updateMany({
              where: {
                id: cash.id,
                reservedCash: { gte: otherClaims.plus(fromReserve) },
                availableCash: { gte: additional },
              },
              data: {
                reservedCash: { decrement: fromReserve },
                availableCash: { decrement: additional },
                version: { increment: 1 },
              },
            });
            if (cashChanged.count !== 1) throw new Error("ORDER_RESERVE_INCONSISTENT");
            const after = await tx.terminalPortfolioCashAccount.findUniqueOrThrow({ where: { id: cash.id } });
            cashAfter = after.availableCash.plus(after.reservedCash);
            await tx.terminalCashLedgerEntry.create({
              data: {
                portfolioId: order.portfolioId,
                cashAccountId: cash.id,
                amount: gross.neg(),
                availableCashAfter: after.availableCash,
                reservedCashAfter: after.reservedCash,
                kind: "BUY_FILL",
                status: "POSTED",
                description: `Bought ${quantity.toFixed(0)} ${order.symbol}`,
                relatedOrderId: order.id,
                idempotencyKey: `tse-buy:${order.id}:${cumulativeKey}`,
                actorUserId: order.createdByUserId,
                source: "terminal_stock",
              },
            });
            if (fee.greaterThan(0)) {
              await tx.terminalCashLedgerEntry.create({
                data: {
                  portfolioId: order.portfolioId,
                  cashAccountId: cash.id,
                  amount: fee.neg(),
                  availableCashAfter: after.availableCash,
                  reservedCashAfter: after.reservedCash,
                  kind: "TRADING_FEE",
                  status: "POSTED",
                  description: `RMA trading fee for ${order.symbol} purchase`,
                  relatedOrderId: order.id,
                  idempotencyKey: `tse-fee:${order.id}:${cumulativeKey}`,
                  actorUserId: order.createdByUserId,
                  source: "terminal_stock",
                },
              });
            }
          } else {
            await tx.$queryRaw`SELECT "id" FROM "TerminalPortfolioCashAccount" WHERE "portfolioId" = ${order.portfolioId} FOR UPDATE`;
            const cash = await tx.terminalPortfolioCashAccount.findUnique({ where: { portfolioId: order.portfolioId } });
            if (!cash) throw new Error("ORDER_CASH_ACCOUNT_MISSING");
            const cashDelta = gross.minus(fee);
            const after = await tx.terminalPortfolioCashAccount.update({
              where: { id: cash.id },
              data: { availableCash: { increment: cashDelta }, version: { increment: 1 } },
            });
            cashAfter = after.availableCash.plus(after.reservedCash);
            await tx.terminalCashLedgerEntry.create({
              data: {
                portfolioId: order.portfolioId,
                cashAccountId: cash.id,
                amount: gross,
                availableCashAfter: after.availableCash,
                reservedCashAfter: after.reservedCash,
                kind: "SELL_FILL",
                status: "POSTED",
                description: `Sold ${quantity.toFixed(0)} ${order.symbol}`,
                relatedOrderId: order.id,
                idempotencyKey: `tse-sell:${order.id}:${cumulativeKey}`,
                actorUserId: order.createdByUserId,
                source: "terminal_stock",
              },
            });
            if (fee.greaterThan(0)) {
              await tx.terminalCashLedgerEntry.create({
                data: {
                  portfolioId: order.portfolioId,
                  cashAccountId: cash.id,
                  amount: fee.neg(),
                  availableCashAfter: after.availableCash,
                  reservedCashAfter: after.reservedCash,
                  kind: "TRADING_FEE",
                  status: "POSTED",
                  description: `RMA trading fee for ${order.symbol} sale`,
                  relatedOrderId: order.id,
                  idempotencyKey: `tse-fee:${order.id}:${cumulativeKey}`,
                  actorUserId: order.createdByUserId,
                  source: "terminal_stock",
                },
              });
            }
          }

          await tx.terminalPosition.update({
            where: { id: position.id },
            data: {
              quantity: nextQuantity,
              averageCost: nextAverage.toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP),
              ...(order.side === "SELL" ? { realizedGainLoss: { increment: realized } } : {}),
            },
          });
          await tx.terminalOrderFill.create({
            data: {
              orderId,
              quantity,
              price: fillPrice,
              fee,
              idempotencyKey: `tse-cumulative:${cumulativeKey}`,
              executedAt: now,
            },
          });
          await tx.terminalPortfolioActivity.create({
            data: {
              portfolioId: order.portfolioId,
              kind: order.side === "BUY" ? "BUY_FILL" : "SELL_FILL",
              occurredAt: now,
              amount: order.side === "BUY" ? gross.neg() : gross,
              symbol: order.symbol,
              quantity,
              price: fillPrice,
              orderId,
              description: `${order.side === "BUY" ? "Bought" : "Sold"} ${quantity.toFixed(0)} ${order.symbol}`,
              cashAfter,
            },
          });
          if (fee.greaterThan(0)) {
            await tx.terminalPortfolioActivity.create({
              data: {
                portfolioId: order.portfolioId,
                kind: "TRADING_FEE",
                occurredAt: now,
                amount: fee.neg(),
                symbol: order.symbol,
                orderId,
                description: `RMA trading fee · ${order.symbol}`,
                cashAfter,
              },
            });
          }
          if (order.side === "SELL") {
            await tx.terminalPortfolioActivity.create({
              data: {
                portfolioId: order.portfolioId,
                kind: "REALIZED_GAIN_LOSS",
                occurredAt: now,
                amount: realized,
                symbol: order.symbol,
                quantity,
                price: fillPrice,
                orderId,
                description: `Realized ${realized.greaterThanOrEqualTo(0) ? "gain" : "loss"} · ${order.symbol}`,
                cashAfter,
              },
            });
          }
          fillSummary = {
            quantity: serializeQuantity(quantity),
            price: serializePrice(fillPrice) ?? 0,
            fee: serializeMoney(fee),
          };
        }
      }
    }

    let nextStatus = externalStatus(snapshot.status);
    if (remoteFilled.greaterThan(0) && remoteFilled.greaterThanOrEqualTo(order.quantity)) {
      nextStatus = "FILLED";
    } else if (nextStatus === "FILLED" && snapshot.filledQuantity != null && remoteFilled.lessThan(order.quantity)) {
      nextStatus = "PARTIAL";
    } else if (snapshot.status === "open" && remoteFilled.greaterThan(0)) nextStatus = "PARTIAL";
    if (snapshot.filledQuantity == null && nextStatus === "FILLED") nextStatus = "OPEN";
    const terminal = nextStatus === "FILLED" || nextStatus === "CANCELLED" || nextStatus === "REJECTED";
    const updated = await tx.terminalOrder.update({
      where: { id: orderId },
      data: {
        status: nextStatus,
        filledQuantity: remoteFilled,
        ...(snapshot.averageFillPrice != null ? { averageFillPrice: snapshot.averageFillPrice } : {}),
        ...(snapshot.rejectReason ? { rejectReason: snapshot.rejectReason } : {}),
        ...(snapshot.updatedAt ? { updatedAt: new Date(snapshot.updatedAt) } : {}),
        ...(terminal ? { completedAt: new Date() } : {}),
      },
    });

    if (terminal && (order.side === "BUY" || order.instrumentKind === "FUTURES")) {
      await releaseOrderReserve(
        tx,
        { id: order.id, portfolioId: order.portfolioId, symbol: order.symbol, status: row.status, createdByUserId: order.createdByUserId, instrumentKind: order.instrumentKind as "STOCK" | "BOND" | "FUTURES" },
        nextStatus as "FILLED" | "CANCELLED" | "REJECTED",
        nextStatus === "FILLED" ? `Released unused reserve for ${order.symbol} order` : `Released reserve after ${nextStatus.toLowerCase()} ${order.symbol} order`,
      );
      const final = await tx.terminalOrder.findUniqueOrThrow({ where: { id: orderId } });
      return { portfolioId: order.portfolioId, newFill: fillSummary, row: final as unknown as LocalOrderRow };
    }
    return { portfolioId: order.portfolioId, newFill: fillSummary, row: updated as unknown as LocalOrderRow };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

  if (result.newFill && result.row) {
    await logFill({
      userId: result.row.createdByUserId,
      orderId,
      portfolioId: result.portfolioId,
      symbol: result.row.symbol,
      instrumentKind: result.row.instrumentKind,
      side: result.row.side,
      quantity: result.newFill.quantity,
      filledQuantity: serializeQuantity(result.row.filledQuantity),
      orderQuantity: serializeQuantity(result.row.quantity),
      price: result.newFill.price,
      fee: result.newFill.fee,
      status: result.row.status,
    });

    if (
      result.row.side === "BUY" &&
      (result.row.instrumentKind === "STOCK" || result.row.instrumentKind === "BOND" || result.row.instrumentKind === "FUTURES")
    ) {
      const { maybeAddPurchasedSecurityToWatchlist } = await import(
        "@/server/terminal-watchlist-preferences.service"
      );
      await maybeAddPurchasedSecurityToWatchlist(
        result.row.createdByUserId,
        result.portfolioId,
        result.row.symbol,
        result.row.instrumentKind,
      );
    }
  }
  return { orderId, portfolioId: result.portfolioId, newFill: result.newFill, row: result.row };
}

async function rejectLocalOrder(orderId: string, reason: string): Promise<void> {
  const prisma = await requirePrisma();
  await prisma.$transaction(async (tx) => {
    const order = await tx.terminalOrder.findUnique({ where: { id: orderId } });
    if (!order || !OPEN_STATUS.includes(order.status as (typeof OPEN_STATUS)[number])) return;
    if (order.side === "BUY" || order.instrumentKind === "FUTURES") {
      await releaseOrderReserve(
        tx,
        { id: order.id, portfolioId: order.portfolioId, symbol: order.symbol, status: order.status, createdByUserId: order.createdByUserId, instrumentKind: order.instrumentKind as "STOCK" | "BOND" | "FUTURES" },
        "REJECTED",
        `Released reserve after TSE rejected ${order.symbol} order`,
      );
    } else {
      await tx.terminalOrder.update({ where: { id: order.id }, data: { status: "REJECTED", rejectReason: reason, completedAt: new Date() } });
    }
    await tx.terminalOrder.update({ where: { id: order.id }, data: { rejectReason: reason } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

async function linkExternalOrder(orderId: string, externalId: string): Promise<void> {
  const prisma = await requirePrisma();
  await prisma.terminalOrder.updateMany({
    where: { id: orderId, instrumentKind: { in: ["STOCK", "BOND", "FUTURES"] }, executionVenue: "TSE", externalTseOrderId: null },
    data: { externalTseOrderId: externalId },
  });
}

async function reconcileOne(
  client: TseMarketClient,
  row: LocalOrderRow,
): Promise<OrderRecord | null> {
  let externalId = row.externalTseOrderId;
  if (!externalId && row.clientKey && client.findExternalOrderByClientKey) {
    const lastLookup = syncThrottle.get(`client:${row.clientKey}`) ?? 0;
    if (Date.now() - lastLookup < 2_000) return getLocalOrderRecord(row.portfolioId, row.id);
    syncThrottle.set(`client:${row.clientKey}`, Date.now());
    const match = await client.findExternalOrderByClientKey(row.clientKey);
    if (match) {
      externalId = match.id;
      await linkExternalOrder(row.id, externalId);
      await applyExternalSnapshot(row.id, match);
      syncThrottle.set(externalId, Date.now());
      return getLocalOrderRecord(row.portfolioId, row.id);
    }
  }
  if (externalId && client.getExternalOrder) {
    const lastSync = syncThrottle.get(externalId) ?? 0;
    if (Date.now() - lastSync >= 2_000) {
      syncThrottle.set(externalId, Date.now());
      let snapshot = await client.getExternalOrder(externalId);
      // TSE's single-order route may lag or omit futures state. Check the recent
      // order list too, and require an exact external ID match before applying it.
      if (
        row.instrumentKind === "FUTURES"
        && row.clientKey
        && client.findExternalOrderByClientKey
        && (!snapshot || snapshot.status !== "filled" || snapshot.filledQuantity == null)
      ) {
        const listed = await client.findExternalOrderByClientKey(row.clientKey);
        if (listed?.id === externalId) {
          const listedHasMoreFills = listed.filledQuantity != null
            && (snapshot?.filledQuantity == null || listed.filledQuantity > snapshot.filledQuantity);
          const listedHasNewerStatus = listed.status === "filled" && snapshot?.status !== "filled"
            || (listed.status === "partial" || listed.status === "cancelled" || listed.status === "rejected")
              && snapshot?.status === "open";
          if (!snapshot || listedHasMoreFills || listedHasNewerStatus) snapshot = listed;
        }
      }
      if (snapshot) await applyExternalSnapshot(row.id, snapshot);
    }
  }
  return getLocalOrderRecord(row.portfolioId, row.id);
}

export async function syncTerminalStockOrders(
  portfolioIds: string[],
  client: TseMarketClient,
): Promise<void> {
  if (portfolioIds.length === 0 || !client.getExternalOrder) return;
  const prisma = await requirePrisma();
  const rows = await prisma.terminalOrder.findMany({
    where: {
      portfolioId: { in: portfolioIds },
      instrumentKind: { in: ["STOCK", "BOND", "FUTURES"] },
      executionVenue: "TSE",
      status: { in: [...OPEN_STATUS] },
    },
    orderBy: { updatedAt: "asc" },
    take: 20,
  });
  let cursor = 0;
  const workers = Array.from({ length: Math.min(3, rows.length) }, async () => {
    while (cursor < rows.length) {
      const row = rows[cursor++];
      if (!row) continue;
      try {
        await reconcileOne(client, row as unknown as LocalOrderRow);
      } catch (error) {
        console.error("[terminal-stock-order] order reconciliation deferred", { orderId: row.id, error });
      }
    }
  });
  await Promise.all(workers);
}

export async function submitTerminalStockOrder(input: {
  userId: string;
  order: OrderPreviewInput;
  client: TseMarketClient;
}): Promise<SubmitOrderResult> {
  const client = input.client;
  if (client.mode !== "live") return { ok: false, errors: ["TSE trading is unavailable."], code: "unavailable" };
  if (client.tradingAvailable === false) return { ok: false, errors: ["TSE trading is not configured."], code: "unavailable" };

  const clientKey = input.order.clientKey?.trim() || globalThis.crypto.randomUUID();
  if (clientKey.length > 64) return { ok: false, errors: ["Order request ID is invalid."], code: "validation" };
  const order: OrderPreviewInput = {
    ...input.order,
    symbol: input.order.symbol.trim().toUpperCase(),
    instrumentKind: input.order.instrumentKind === "FUTURES"
      ? "FUTURES"
      : input.order.instrumentKind === "BOND" ? "BOND" : "STOCK",
    clientKey,
  };

  const existing = await requirePrisma().then((prisma) => prisma.terminalOrder.findUnique({
    where: { portfolioId_clientKey: { portfolioId: order.portfolioId, clientKey } },
  }));
  if (existing) {
    if (!sameRequest(existing as LocalOrderRow, order)) return { ok: false, errors: ["Order request ID was already used for another order."], code: "validation" };
    const reconciled = await reconcileOne(client, existing as unknown as LocalOrderRow);
    if (existing.status === "REJECTED") {
      return { ok: false, errors: [existing.rejectReason ?? "TSE rejected the order."], code: "validation" };
    }
    if (reconciled && !existing.externalTseOrderId) {
      return { ok: false, errors: ["TSE has not confirmed this order yet. Its status is being reconciled."], code: "pending_reconciliation" };
    }
    if (reconciled?.status === "rejected") return { ok: false, errors: [reconciled.rejectReason ?? "TSE rejected the order."], code: "validation" };
    if (reconciled) return { ok: true, order: reconciled };
  }

  if (isTseDailyMaintenanceWindow()) {
    return { ok: false, errors: [TSE_DAILY_MAINTENANCE_MESSAGE], code: "validation" };
  }

  const preview = await client.previewOrder(order);
  if (!preview.ok) return { ok: false, errors: preview.errors, code: "validation" };
  const reserveAmount = order.side === "buy" || order.instrumentKind === "FUTURES"
    ? preview.reserveAmount ?? Number((preview.estimatedValue + preview.estimatedFees).toFixed(2))
    : 0;

  let reserved: { orderId: string; existing: boolean };
  try {
    reserved = await reserveOrder({
      userId: input.userId,
      order,
      clientKey,
      estimatedValue: preview.estimatedValue,
      reserveAmount,
      futuresId: preview.futuresId,
      contractSize: preview.contractSize,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Order could not be reserved.";
    const mapped: Record<string, string> = {
      INSUFFICIENT_CASH: "Insufficient buying power for this order.",
      INSUFFICIENT_SHARES: "You do not have enough unreserved units for this order.",
      PORTFOLIO_UNAVAILABLE: "This portfolio is unavailable.",
      ORDER_REQUEST_ID_REUSED: "Order request ID was already used for another order.",
    };
    return { ok: false, errors: [mapped[reason] ?? "Unable to reserve this order."], code: "validation" };
  }

  const orderRecord = await getLocalOrderRecord(order.portfolioId, reserved.orderId);
  if (reserved.existing) {
    if (!orderRecord) return { ok: false, errors: ["Order could not be loaded."], code: "unavailable" };
    return { ok: true, order: orderRecord };
  }

  if (isTseDailyMaintenanceWindow()) {
    await rejectLocalOrder(reserved.orderId, TSE_DAILY_MAINTENANCE_MESSAGE);
    return { ok: false, errors: [TSE_DAILY_MAINTENANCE_MESSAGE], code: "validation" };
  }

  let externalResult: SubmitOrderResult;
  try {
    externalResult = await client.submitOrder(order);
  } catch {
    externalResult = {
      ok: false,
      errors: ["TSE did not return a clear order result. The request is being held for reconciliation."],
      code: "pending_reconciliation",
    };
  }
  if (!externalResult.ok) {
    if (externalResult.code === "pending_reconciliation") {
      const row = await requirePrisma().then((prisma) => prisma.terminalOrder.findUniqueOrThrow({ where: { id: reserved.orderId } }));
      const reconciled = await reconcileOne(client, row as unknown as LocalOrderRow);
      if (reconciled && row.externalTseOrderId) return { ok: true, order: reconciled };
      return { ok: false, errors: externalResult.errors, code: "pending_reconciliation" };
    }
    await rejectLocalOrder(reserved.orderId, externalResult.errors.join(" "));
    return externalResult;
  }

  await linkExternalOrder(reserved.orderId, externalResult.order.id);
  const snapshot: ExternalTseOrderSnapshot = {
    id: externalResult.order.id,
    status: externalResult.order.status,
    quantity: externalResult.order.quantity,
    filledQuantity: externalResult.order.filledQuantity,
    averageFillPrice: externalResult.order.averageFillPrice,
    rejectReason: externalResult.order.rejectReason,
    updatedAt: externalResult.order.updatedAt,
  };
  await applyExternalSnapshot(reserved.orderId, snapshot);
  const finalOrder = await getLocalOrderRecord(order.portfolioId, reserved.orderId);
  if (!finalOrder) return { ok: false, errors: ["The order was accepted but could not be loaded."], code: "pending_reconciliation" };
  if (finalOrder.status === "rejected") {
    return { ok: false, errors: [finalOrder.rejectReason ?? "TSE rejected the order."], code: "validation" };
  }
  return { ok: true, order: finalOrder };
}

export async function cancelTerminalStockOrder(input: {
  userId: string;
  portfolioId: string;
  orderId: string;
  client: TseMarketClient;
}): Promise<CancelOrderResult> {
  const prisma = await requirePrisma();
  const row = await prisma.terminalOrder.findFirst({
    where: {
      id: input.orderId,
      portfolioId: input.portfolioId,
      createdByUserId: input.userId,
      instrumentKind: { in: ["STOCK", "BOND", "FUTURES"] },
      executionVenue: "TSE",
    },
  });
  if (!row) return { ok: false, errors: ["Order not found."] };
  if (!OPEN_STATUS.includes(row.status as (typeof OPEN_STATUS)[number])) {
    return { ok: false, errors: ["Only open orders can be cancelled."] };
  }
  if (!input.client.cancelExternalOrder) return { ok: false, errors: ["TSE cancellation is unavailable."] };

  let externalId = row.externalTseOrderId;
  if (!externalId && row.clientKey && input.client.findExternalOrderByClientKey) {
    const match = await input.client.findExternalOrderByClientKey(row.clientKey);
    if (match) {
      externalId = match.id;
      await linkExternalOrder(row.id, externalId);
      await applyExternalSnapshot(row.id, match);
    }
  }
  if (!externalId) return { ok: false, errors: ["TSE has not confirmed this order yet. Its status is being reconciled."] };

  const snapshot = await input.client.cancelExternalOrder(externalId);
  if (!snapshot) return { ok: false, errors: ["TSE could not confirm the order cancellation. Its reservation remains held."] };
  await applyExternalSnapshot(row.id, snapshot);
  const updated = await getLocalOrderRecord(row.portfolioId, row.id);
  if (!updated) return { ok: false, errors: ["The order could not be loaded after cancellation."] };
  if (updated.status === "cancelled") return { ok: true, order: updated };
  if (updated.status === "filled") return { ok: false, errors: ["The order filled before TSE confirmed cancellation."] };
  return { ok: false, errors: ["TSE has not confirmed the cancellation. The order remains open."] };
}
