import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import type { WriteAuditLogInput } from "@/lib/internal/audit.types";
import { isDatabaseConfigured, prisma } from "@/server/db";
import { isPaperTradingEnabled } from "@/server/paper-trading-mode.service";
import {
  fetchTseCustodyAccountHistory,
  fetchTseCustodyCashBalance,
  isTseCustodyApiConfigured,
  TseCustodyApiError,
} from "@/server/tse-custody-api";

const QUANTITY_SCALE = new Prisma.Decimal("100000000");
const HISTORY_LIMIT = 100;
const HISTORY_PAGE_LIMIT = 20;
const BOND_REDEMPTION_DESCRIPTION_PREFIX = "Bond redemption ·";

type BondCashflowKind = "COUPON" | "REDEMPTION";

type BondCashflow = {
  kind: BondCashflowKind;
  symbol: string;
  amountCents: number;
  occurredAt: Date;
  idempotencyKey: string;
};

type HoldingState = {
  quantity: Prisma.Decimal;
  costBasis: Prisma.Decimal;
};

type CashflowAllocation = {
  positionId: string;
  portfolioId: string;
  portfolioName: string;
  userId: string;
  quantity: Prisma.Decimal;
  costBasis: Prisma.Decimal;
  amountCents: number;
};

type LedgerFill = {
  portfolioId: string;
  side: "BUY" | "SELL";
  quantity: Prisma.Decimal;
  price: Prisma.Decimal;
  fee: Prisma.Decimal;
  executedAt: Date;
};

type NewHistoryEntry = { value: unknown; fingerprint: string };

type HistoryBatch = {
  entries: NewHistoryEntry[];
  nextBoundaryFingerprint: string | null;
  pages: number;
  complete: boolean;
};

type PriorRedemption = {
  portfolioId: string;
  quantity: Prisma.Decimal;
  occurredAt: Date;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const row = asRecord(value);
  if (row) {
    return `{${Object.keys(row).sort().map((key) => `${JSON.stringify(key)}:${stableJson(row[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function historyEntryFingerprint(value: unknown): string {
  return crypto.createHash("sha256").update(stableJson(value)).digest("hex");
}

function cursorSettingKey(accountId: string): string {
  const digest = crypto.createHash("sha256").update(accountId.toLowerCase()).digest("hex");
  return `terminalTseBondCashflowCursor:${digest}`;
}

async function readHistoryCursor(key: string): Promise<string | null> {
  const setting = await prisma.platformSetting.findUnique({ where: { key }, select: { value: true } });
  const value = asRecord(setting?.value);
  return typeof value?.boundaryFingerprint === "string" ? value.boundaryFingerprint : null;
}

async function scanHistoryAfterCursor(
  accountId: string,
  boundaryFingerprint: string | null,
): Promise<HistoryBatch> {
  const entries: NewHistoryEntry[] = [];
  const seen = new Set<string>();
  let offset = 0;
  let pages = 0;
  let boundaryFound = false;
  let reachedHistoryEnd = false;

  do {
    const page = await fetchTseCustodyAccountHistory(HISTORY_LIMIT, offset);
    if (page.accountId && page.accountId.toLowerCase() !== accountId.toLowerCase()) {
      throw new TseCustodyApiError("The TSE account history belongs to a different custody account.", true);
    }
    pages += 1;
    for (const value of page.entries) {
      const fingerprint = historyEntryFingerprint(value);
      if (boundaryFingerprint && fingerprint === boundaryFingerprint) {
        boundaryFound = true;
        break;
      }
      if (!seen.has(fingerprint)) {
        seen.add(fingerprint);
        entries.push({ value, fingerprint });
      }
    }

    if (!boundaryFingerprint || boundaryFound) break;
    if (page.entries.length < HISTORY_LIMIT) {
      reachedHistoryEnd = true;
      break;
    }
    offset += page.entries.length;
  } while (pages < HISTORY_PAGE_LIMIT);

  const complete = !boundaryFingerprint || boundaryFound || reachedHistoryEnd;
  return {
    entries,
    nextBoundaryFingerprint: entries.at(-1)?.fingerprint ?? boundaryFingerprint,
    pages,
    complete,
  };
}

async function writeHistoryCursor(key: string, boundaryFingerprint: string): Promise<void> {
  await prisma.platformSetting.upsert({
    where: { key },
    create: { key, value: { boundaryFingerprint } },
    update: { value: { boundaryFingerprint } },
  });
}

function textField(row: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

function positiveCents(value: string): number | null {
  const match = value.trim().match(/^\+?(0|[1-9]\d{0,7})(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

function parseDate(value: unknown): Date | null {
  let milliseconds: number;
  if (typeof value === "number" && Number.isFinite(value)) {
    milliseconds = value < 100_000_000_000 ? value * 1_000 : value;
  } else if (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim())) {
    const numeric = Number(value);
    milliseconds = numeric < 100_000_000_000 ? numeric * 1_000 : numeric;
  } else if (typeof value === "string") {
    milliseconds = Date.parse(value);
  } else {
    return null;
  }
  if (!Number.isFinite(milliseconds)) return null;
  const date = new Date(milliseconds);
  return Number.isFinite(date.getTime()) ? date : null;
}

function classifyCashflow(type: string): BondCashflowKind | null {
  const normalized = type.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (/\bcoupon\b/.test(normalized)) return "COUPON";
  if (/\b(redemption|maturity|matured|called)\b/.test(normalized)) return "REDEMPTION";
  if (/\bbond\b/.test(normalized) && /\bcall\b/.test(normalized)) return "REDEMPTION";
  return null;
}

function normalizeSymbol(asset: string): string {
  return asset
    .trim()
    .replace(/^bond(?:\s*[:/-]\s*|\s+)/i, "")
    .replace(/\s*\(bond\)$/i, "")
    .toUpperCase();
}

function parseCashflow(value: unknown, accountId: string): BondCashflow | null {
  const row = asRecord(value);
  if (!row) return null;
  const type = textField(row, "type", "transaction_type", "transactionType", "kind");
  const asset = textField(row, "asset", "symbol", "bond_symbol", "bondSymbol");
  const cashTotal = textField(row, "cash_total", "cashTotal", "amount");
  const occurredAt = parseDate(row.timestamp ?? row.occurred_at ?? row.occurredAt ?? row.created_ts);
  if (!type || !asset || !cashTotal || !occurredAt) return null;

  const kind = classifyCashflow(type);
  const amountCents = positiveCents(cashTotal);
  const symbol = normalizeSymbol(asset);
  if (!kind || !amountCents || !/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(symbol)) return null;

  const quantity = textField(row, "quantity", "units");
  const sourceId = textField(row, "ledger_entry_id", "entry_id", "transaction_id", "transactionId", "trade_id", "id");
  const identity = sourceId
    ? `${accountId}\u001f${kind}\u001f${symbol}\u001f${sourceId}`
    : `${accountId}\u001f${kind}\u001f${symbol}\u001f${type.toLowerCase()}\u001f${occurredAt.toISOString()}\u001f${amountCents}\u001f${quantity ?? ""}`;
  const digest = crypto.createHash("sha256").update(identity).digest("hex");

  return {
    kind,
    symbol,
    amountCents,
    occurredAt,
    idempotencyKey: `tse-bond-cashflow:${digest}`,
  };
}

function zeroHolding(): HoldingState {
  return { quantity: new Prisma.Decimal(0), costBasis: new Prisma.Decimal(0) };
}

function applyFill(state: HoldingState, fill: LedgerFill): boolean {
  if (fill.side === "BUY") {
    state.quantity = state.quantity.plus(fill.quantity);
    state.costBasis = state.costBasis.plus(fill.quantity.mul(fill.price)).plus(fill.fee);
    return true;
  }
  if (state.quantity.lessThan(fill.quantity)) return false;
  const averageCost = state.quantity.isZero() ? new Prisma.Decimal(0) : state.costBasis.div(state.quantity);
  state.quantity = state.quantity.minus(fill.quantity);
  state.costBasis = state.costBasis.minus(averageCost.mul(fill.quantity));
  if (state.quantity.isZero()) state.costBasis = new Prisma.Decimal(0);
  return true;
}

function applyRedemption(state: HoldingState, redemptionQuantity: Prisma.Decimal): boolean {
  if (!redemptionQuantity.greaterThan(0) || state.quantity.lessThan(redemptionQuantity)) return false;
  const averageCost = state.costBasis.div(state.quantity);
  state.quantity = state.quantity.minus(redemptionQuantity);
  state.costBasis = state.costBasis.minus(averageCost.mul(redemptionQuantity));
  if (state.quantity.isZero()) state.costBasis = new Prisma.Decimal(0);
  return true;
}

function quantityUnits(quantity: Prisma.Decimal): bigint {
  return BigInt(quantity.mul(QUANTITY_SCALE).toFixed(0));
}

function allocateAmountCents(
  amountCents: number,
  holders: { portfolioId: string; quantity: Prisma.Decimal }[],
): Map<string, number> {
  const positiveHolders = holders
    .map((holder) => ({ ...holder, units: quantityUnits(holder.quantity) }))
    .filter((holder) => holder.units > 0n)
    .sort((a, b) => a.portfolioId.localeCompare(b.portfolioId));
  const totalUnits = positiveHolders.reduce((total, holder) => total + holder.units, 0n);
  if (totalUnits === 0n) return new Map();

  const amount = BigInt(amountCents);
  const splits = positiveHolders.map((holder) => {
    const numerator = amount * holder.units;
    return {
      portfolioId: holder.portfolioId,
      cents: numerator / totalUnits,
      remainder: numerator % totalUnits,
    };
  });
  const allocated = splits.reduce((total, split) => total + split.cents, 0n);
  const remaining = Number(amount - allocated);
  splits.sort((a, b) => {
    if (a.remainder === b.remainder) return a.portfolioId.localeCompare(b.portfolioId);
    return a.remainder > b.remainder ? -1 : 1;
  });
  for (let index = 0; index < remaining; index += 1) splits[index].cents += 1n;
  return new Map(splits.map((split) => [split.portfolioId, Number(split.cents)]));
}

async function loadCashflowAllocations(event: BondCashflow): Promise<CashflowAllocation[] | null> {
  const [positions, fills, redemptionRows] = await Promise.all([
    prisma.terminalPosition.findMany({
      where: { symbol: event.symbol, instrumentKind: "BOND" },
      select: {
        id: true,
        portfolioId: true,
        quantity: true,
        portfolio: { select: { name: true, ownerUserId: true } },
      },
    }),
    prisma.terminalOrderFill.findMany({
      where: { order: { symbol: event.symbol, instrumentKind: "BOND" } },
      orderBy: [{ executedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      select: {
        quantity: true,
        price: true,
        fee: true,
        executedAt: true,
        order: { select: { portfolioId: true, side: true } },
      },
    }),
    prisma.terminalPortfolioActivity.findMany({
      where: {
        symbol: event.symbol,
        kind: "DIVIDEND",
        description: { startsWith: BOND_REDEMPTION_DESCRIPTION_PREFIX },
      },
      orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
      select: { portfolioId: true, quantity: true, occurredAt: true },
    }),
  ]);

  const positionByPortfolio = new Map(positions.map((position) => [position.portfolioId, position]));
  const fillsForReplay: LedgerFill[] = fills.map((fill) => ({
    portfolioId: fill.order.portfolioId,
    side: fill.order.side,
    quantity: fill.quantity,
    price: fill.price,
    fee: fill.fee,
    executedAt: fill.executedAt,
  }));
  const redemptions: PriorRedemption[] = [];
  for (const row of redemptionRows) {
    if (!row.quantity || !row.quantity.greaterThan(0)) return null;
    redemptions.push({ portfolioId: row.portfolioId, quantity: row.quantity, occurredAt: row.occurredAt });
  }

  const portfolioIds = new Set([
    ...positionByPortfolio.keys(),
    ...fillsForReplay.map((fill) => fill.portfolioId),
    ...redemptions.map((redemption) => redemption.portfolioId),
  ]);
  const stateByPortfolio = new Map<string, HoldingState>();
  for (const portfolioId of portfolioIds) stateByPortfolio.set(portfolioId, zeroHolding());

  const timeline = [
    ...fillsForReplay.map((fill) => ({ at: fill.executedAt, kind: "FILL" as const, fill })),
    ...redemptions.map((redemption) => ({ at: redemption.occurredAt, kind: "REDEMPTION" as const, redemption })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime() || (a.kind === "FILL" ? -1 : 1));

  const currentStateByPortfolio = new Map<string, HoldingState>();
  for (const portfolioId of portfolioIds) currentStateByPortfolio.set(portfolioId, zeroHolding());
  for (const item of timeline) {
    const portfolioId = item.kind === "FILL" ? item.fill.portfolioId : item.redemption.portfolioId;
    const state = currentStateByPortfolio.get(portfolioId)!;
    const ok = item.kind === "FILL"
      ? applyFill(state, item.fill)
      : applyRedemption(state, item.redemption.quantity);
    if (!ok) return null;

    const beforeEvent = item.at.getTime() < event.occurredAt.getTime();
    if (beforeEvent) {
      const asOfState = stateByPortfolio.get(portfolioId)!;
      const asOfOk = item.kind === "FILL"
        ? applyFill(asOfState, item.fill)
        : applyRedemption(asOfState, item.redemption.quantity);
      if (!asOfOk) return null;
    }
  }

  for (const [portfolioId, position] of positionByPortfolio) {
    const replayed = currentStateByPortfolio.get(portfolioId) ?? zeroHolding();
    if (replayed.quantity.minus(position.quantity).abs().greaterThan("0.00000001")) return null;
  }
  for (const [portfolioId, replayed] of currentStateByPortfolio) {
    if (replayed.quantity.greaterThan(0) && !positionByPortfolio.has(portfolioId)) return null;
  }

  const eligible = [...stateByPortfolio.entries()]
    .map(([portfolioId, state]) => ({ portfolioId, state, position: positionByPortfolio.get(portfolioId) }))
    .filter((row) => row.state.quantity.greaterThan(0));
  if (eligible.some((row) => !row.position?.portfolio.ownerUserId)) return null;

  const amounts = allocateAmountCents(event.amountCents, eligible.map(({ portfolioId, state }) => ({
    portfolioId,
    quantity: state.quantity,
  })));

  return eligible.map(({ portfolioId, state, position }) => ({
    positionId: position!.id,
    portfolioId,
    portfolioName: position!.portfolio.name,
    userId: position!.portfolio.ownerUserId!,
    quantity: state.quantity,
    costBasis: state.costBasis,
    amountCents: amounts.get(portfolioId) ?? 0,
  }));
}

function moneyFromCents(cents: number): Prisma.Decimal {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const dollars = Math.floor(absolute / 100);
  const fraction = String(absolute % 100).padStart(2, "0");
  return new Prisma.Decimal(`${sign}${dollars}.${fraction}`);
}

function formatCents(cents: number): string {
  return moneyFromCents(cents).toFixed(2);
}

async function applyCashflow(event: BondCashflow, allocations: CashflowAllocation[]) {
  if (allocations.length === 0) return { status: "no_rma_holdings" as const, notifications: [] as { input: WriteAuditLogInput; metadata: Record<string, unknown> }[] };

  const allocationsToWrite = allocations
    .filter((allocation) => event.kind === "REDEMPTION" || allocation.amountCents > 0)
    .sort((a, b) => a.portfolioId.localeCompare(b.portfolioId));
  if (allocationsToWrite.length === 0) return { status: "no_creditable_allocation" as const, notifications: [] as { input: WriteAuditLogInput; metadata: Record<string, unknown> }[] };

  const result = await prisma.$transaction(async (tx) => {
    for (const allocation of allocationsToWrite) {
      if (event.kind === "REDEMPTION") {
        await tx.$queryRaw`SELECT "id" FROM "TerminalPosition" WHERE "id" = ${allocation.positionId} FOR UPDATE`;
      }
      await tx.terminalPortfolioCashAccount.upsert({
        where: { portfolioId: allocation.portfolioId },
        create: { portfolioId: allocation.portfolioId, availableCash: 0, reservedCash: 0 },
        update: {},
      });
    }
    for (const allocation of allocationsToWrite) {
      await tx.$queryRaw`SELECT "id" FROM "TerminalPortfolioCashAccount" WHERE "portfolioId" = ${allocation.portfolioId} FOR UPDATE`;
    }

    const priorCredit = await tx.terminalCashLedgerEntry.findFirst({
      where: {
        idempotencyKey: event.idempotencyKey,
        portfolioId: { in: allocationsToWrite.map((allocation) => allocation.portfolioId) },
      },
      select: { id: true },
    });
    if (priorCredit) return { status: "duplicate" as const, notifications: [] as { input: WriteAuditLogInput; metadata: Record<string, unknown> }[] };

    const notifications: { input: WriteAuditLogInput; metadata: Record<string, unknown> }[] = [];
    for (const allocation of allocationsToWrite) {
      const cash = await tx.terminalPortfolioCashAccount.findUniqueOrThrow({
        where: { portfolioId: allocation.portfolioId },
      });
      const amount = moneyFromCents(allocation.amountCents);
      const after = await tx.terminalPortfolioCashAccount.update({
        where: { id: cash.id },
        data: { availableCash: { increment: amount }, version: { increment: 1 } },
      });
      const label = event.kind === "COUPON" ? "Bond coupon" : "Bond redemption";
      const description = `${label} · ${event.symbol}`;
      const ledger = await tx.terminalCashLedgerEntry.create({
        data: {
          portfolioId: allocation.portfolioId,
          cashAccountId: cash.id,
          amount,
          availableCashAfter: after.availableCash,
          reservedCashAfter: after.reservedCash,
          kind: "DIVIDEND",
          status: "POSTED",
          description,
          externalReference: event.idempotencyKey,
          idempotencyKey: event.idempotencyKey,
          actorUserId: allocation.userId,
          source: "tse_bond_cashflow",
        },
      });
      await tx.terminalPortfolioActivity.create({
        data: {
          portfolioId: allocation.portfolioId,
          kind: "DIVIDEND",
          occurredAt: event.occurredAt,
          amount,
          symbol: event.symbol,
          quantity: event.kind === "REDEMPTION" ? allocation.quantity : null,
          description,
          cashAfter: after.availableCash.plus(after.reservedCash),
        },
      });

      if (event.kind === "REDEMPTION") {
        const realizedGainLoss = moneyFromCents(allocation.amountCents).minus(
          allocation.costBasis.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
        );
        await tx.terminalPosition.update({
          where: { id: allocation.positionId },
          data: {
            quantity: 0,
            averageCost: 0,
            realizedGainLoss: { increment: realizedGainLoss },
          },
        });
      }

      const input: WriteAuditLogInput = {
        targetUserId: allocation.userId,
        action: event.kind === "COUPON" ? "TERMINAL_BOND_COUPON_CREDITED" : "TERMINAL_BOND_REDEMPTION_CREDITED",
        entityType: "USER",
        entityId: ledger.id,
        description: `Credited $${formatCents(allocation.amountCents)} ${event.kind === "COUPON" ? "bond coupon" : "bond redemption"} for ${event.symbol} to ${allocation.portfolioName}`,
        metadata: {
          source: "CRON",
          severity: "action",
          outcome: "SUCCEEDED",
          portfolioId: allocation.portfolioId,
          portfolioName: allocation.portfolioName,
          symbol: event.symbol,
          cashflowKind: event.kind,
          amount: formatCents(allocation.amountCents),
          amountCents: allocation.amountCents,
          units: allocation.quantity.toString(),
          externalReference: event.idempotencyKey,
        },
      };
      const { writeAuditLogInTransaction } = await import("@/server/audit.service");
      const metadata = await writeAuditLogInTransaction(tx, input);
      notifications.push({ input, metadata });
    }
    return { status: "credited" as const, notifications };
  });

  if (result.status === "credited") {
    const { notifyAuditLogAfterCommit } = await import("@/server/audit.service");
    for (const notification of result.notifications) {
      await notifyAuditLogAfterCommit(notification.input, notification.metadata);
    }
  }
  return result;
}

export async function pollTseBondCashflows() {
  if (isPaperTradingEnabled()) return { ok: true, status: "paper_trading_enabled" as const };
  if (!isDatabaseConfigured()) return { ok: false, status: "database_unavailable" as const };
  if (!isTseCustodyApiConfigured()) return { ok: false, status: "not_configured" as const };

  try {
    const balance = await fetchTseCustodyCashBalance();
    const settingKey = cursorSettingKey(balance.accountId);
    const priorBoundary = await readHistoryCursor(settingKey);
    const history = await scanHistoryAfterCursor(balance.accountId, priorBoundary);
    if (!history.complete) {
      return {
        ok: false,
        status: "history_backlog" as const,
        pages: history.pages,
        scanned: history.entries.length,
      };
    }

    const events = history.entries
      .map((entry) => parseCashflow(entry.value, balance.accountId))
      .filter((event): event is BondCashflow => event !== null)
      .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.idempotencyKey.localeCompare(b.idempotencyKey));

    let credited = 0;
    let coupons = 0;
    let redemptions = 0;
    let duplicates = 0;
    let heldForReconciliation = 0;
    for (const event of events) {
      const allocations = await loadCashflowAllocations(event);
      if (!allocations || allocations.length === 0) {
        heldForReconciliation += 1;
        continue;
      }
      const result = await applyCashflow(event, allocations);
      if (result.status === "credited") {
        credited += result.notifications.length;
        if (event.kind === "COUPON") coupons += result.notifications.length;
        else redemptions += result.notifications.length;
      } else if (result.status === "duplicate") {
        duplicates += 1;
      }
    }

    const cursorAdvanced = heldForReconciliation === 0 &&
      history.nextBoundaryFingerprint !== null &&
      history.nextBoundaryFingerprint !== priorBoundary;
    if (cursorAdvanced) await writeHistoryCursor(settingKey, history.nextBoundaryFingerprint!);

    return {
      ok: true,
      status: heldForReconciliation > 0 ? "held_for_reconciliation" as const : "succeeded" as const,
      accountId: balance.accountId,
      pages: history.pages,
      scanned: history.entries.length,
      candidateCashflows: events.length,
      credited,
      coupons,
      redemptions,
      duplicates,
      heldForReconciliation,
      cursorAdvanced,
    };
  } catch (error) {
    return {
      ok: false,
      status: "unavailable" as const,
      message: error instanceof TseCustodyApiError ? error.message : "The TSE bond cashflow check failed.",
    };
  }
}
