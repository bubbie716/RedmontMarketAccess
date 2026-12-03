"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AnimatedSegmentedControl } from "@/components/terminal/animated-segmented-control";
import { MoneyValue } from "@/components/terminal/money-value";
import { SecurityPortfolioTrigger } from "@/components/terminal/security-portfolio-picker";
import {
  TERMINAL_PROCESS_MOTION,
  TerminalProcessError,
  TerminalProcessProcessing,
  TerminalProcessResult,
  waitTerminalProcessMin,
  type TerminalProcessSummaryRow,
} from "@/components/terminal/terminal-process-ui";
import type { OrderTicketDraft } from "@/hooks/use-order-ticket-draft";
import { validateOrderPreview } from "@/lib/terminal/order-validation";
import {
  estimateTerminalTradingFee,
  TERMINAL_TRADING_FEE_LABEL,
  TERMINAL_TRADING_FEE_RATE,
} from "@/lib/terminal/trading-fees";
import { requireExplicitPortfolioId } from "@/lib/terminal/quick-trade";
import { previewTerminalOrder, submitTerminalOrder } from "@/lib/terminal/terminal.functions";
import type {
  Holding,
  MarketSessionStatus,
  OrderPreviewResult,
  OrderRecord,
  OrderSide,
  OrderType,
  SecurityDetail,
  TseDataSourceMode,
} from "@/lib/terminal/types";
import { cn } from "@/lib/utils";

type ProcessPhase = "idle" | "processing" | "success" | "error";

function createOrderClientKey(): string {
  return globalThis.crypto?.randomUUID?.()
    ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function maxAffordableShareQuantity(buyingPower: number, price: number): number {
  if (!Number.isFinite(buyingPower) || buyingPower <= 0 || !Number.isFinite(price) || price <= 0) {
    return 0;
  }

  const totalCost = (quantity: number) => {
    const value = Number((quantity * price).toFixed(2));
    return value + estimateTerminalTradingFee(value);
  };

  let quantity = Math.floor(buyingPower / (price * (1 + TERMINAL_TRADING_FEE_RATE)));
  while (quantity > 0 && totalCost(quantity) > buyingPower) quantity -= 1;
  while (totalCost(quantity + 1) <= buyingPower) quantity += 1;
  return quantity;
}

/** Convert an all-in dollar budget to whole shares, units, or contracts. */
function maxAffordableOrderQuantity(
  budget: number,
  price: number,
  isFutures: boolean,
  contractSize: number,
  position: Holding | null,
  side: OrderSide,
): number {
  return isFutures
    ? maxAffordableFuturesQuantity(budget, price, contractSize, position, side)
    : maxAffordableShareQuantity(budget, price);
}

function estimatedWholeOrderBudget(
  quantity: number,
  price: number,
  isFutures: boolean,
  contractSize: number,
  position: Holding | null,
  side: OrderSide,
): number {
  if (!Number.isInteger(quantity) || quantity <= 0 || !Number.isFinite(price) || price <= 0) {
    return 0;
  }
  const multiplier = isFutures ? contractSize : 1;
  if (!Number.isFinite(multiplier) || multiplier <= 0) return 0;
  const estimatedValue = Number((quantity * price * multiplier).toFixed(2));
  const fee = estimateTerminalTradingFee(estimatedValue);
  if (!isFutures) return Number((estimatedValue + fee).toFixed(2));

  const currentQuantity = position?.quantity ?? 0;
  const direction = side === "buy" ? 1 : -1;
  const isClosingSide = currentQuantity !== 0 && Math.sign(currentQuantity) !== direction;
  const closed = isClosingSide ? Math.min(Math.abs(currentQuantity), quantity) : 0;
  const added = quantity - closed;
  const collateral = added * price * multiplier;
  return Number((collateral + fee).toFixed(2));
}

function maxAffordableFuturesQuantity(
  buyingPower: number,
  price: number,
  contractSize: number,
  position: Holding | null,
  side: OrderSide,
): number {
  if (
    !Number.isFinite(buyingPower) ||
    buyingPower <= 0 ||
    price <= 0 ||
    contractSize <= 0 ||
    !Number.isFinite(price * contractSize)
  ) return 0;
  const current = position?.quantity ?? 0;
  const currentMagnitude = Math.abs(current);
  const direction = side === "buy" ? 1 : -1;
  const affordable = (quantity: number) => {
    const isClosingSide = current !== 0 && Math.sign(current) !== direction;
    const closed = isClosingSide ? Math.min(currentMagnitude, quantity) : 0;
    const added = quantity - closed;
    const collateral = added * price * contractSize;
    const fee = estimateTerminalTradingFee(quantity * price * contractSize);
    return collateral + fee <= buyingPower;
  };
  let low = 0;
  let high = Math.max(1, Math.ceil(currentMagnitude + Math.max(0, buyingPower) / (price * contractSize)) + 1);
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (affordable(mid)) low = mid;
    else high = mid - 1;
  }
  return low;
}

function instrumentKindFor(security: SecurityDetail | null): "STOCK" | "BOND" | "FUTURES" {
  return security?.instrumentKind === "FUTURES"
    ? "FUTURES"
    : security?.instrumentKind === "BOND" ? "BOND" : "STOCK";
}

export function OrderTicket({
  security,
  buyingPower,
  position,
  mode,
  marketClosed,
  marketStatus,
  portfolioId,
  portfolioLabel,
  canTradeSelected = true,
  tradeBlockedReason = null,
  onRequestPortfolioChange,
  onSubmitted,
  onProcessPhaseChange,
  suppressInlineSuccess = false,
  draft,
  className,
  compact = false,
  hidePortfolioControl = false,
  confirmPresentation = "dialog",
  confirmOpen: confirmOpenProp,
  onConfirmOpenChange,
}: {
  /** Null while Quick Trade waits for a ticker — order fields still render. */
  security: SecurityDetail | null;
  buyingPower: number;
  position: Holding | null;
  mode: TseDataSourceMode;
  marketClosed?: boolean;
  /** When set, client Review gating uses full session validation. */
  marketStatus?: MarketSessionStatus;
  portfolioId: string | null;
  portfolioLabel?: string | null;
  canTradeSelected?: boolean;
  tradeBlockedReason?: string | null;
  onRequestPortfolioChange?: () => void;
  onSubmitted?: (result: { order: OrderRecord }) => void;
  onProcessPhaseChange?: (phase: ProcessPhase) => void;
  /** Parent shows success UI (e.g. Quick Trade) — skip inline green message. */
  suppressInlineSuccess?: boolean;
  /** When provided, order inputs are controlled by the parent (mobile sheet + desktop share). */
  draft?: OrderTicketDraft;
  className?: string;
  compact?: boolean;
  /** Parent already renders the portfolio control (Quick Trade). */
  hidePortfolioControl?: boolean;
  /**
   * How to present the post-preview confirmation.
   * - dialog: nested modal (security page)
   * - inline: in-place review step (Quick Trade — no modal stacking)
   */
  confirmPresentation?: "dialog" | "inline";
  /** Controlled confirm/review open state (Quick Trade Escape handling). */
  confirmOpen?: boolean;
  onConfirmOpenChange?: (open: boolean) => void;
}) {
  const previewFn = useServerFn(previewTerminalOrder);
  const submitFn = useServerFn(submitTerminalOrder);
  const [localSide, setLocalSide] = useState<OrderSide>("buy");
  const [localType, setLocalType] = useState<OrderType>("market");
  const [localQuantity, setLocalQuantity] = useState("1");
  const [quantityEntryMode, setQuantityEntryMode] = useState<"quantity" | "dollars">("quantity");
  const [dollarAmount, setDollarAmount] = useState("");
  const [localLimitPrice, setLocalLimitPrice] = useState(() =>
    security ? String(security.lastPrice) : "",
  );
  const [preview, setPreview] = useState<OrderPreviewResult | null>(null);
  const [uncontrolledConfirmOpen, setUncontrolledConfirmOpen] = useState(false);
  const confirmOpen = confirmOpenProp ?? uncontrolledConfirmOpen;
  const setConfirmOpen = (open: boolean) => {
    onConfirmOpenChange?.(open);
    if (confirmOpenProp === undefined) setUncontrolledConfirmOpen(open);
  };
  const [submitting, setSubmitting] = useState(false);
  const [clientKey, setClientKey] = useState<string | null>(null);
  const [processPhase, setProcessPhase] = useState<ProcessPhase>("idle");
  const [submittedOrder, setSubmittedOrder] = useState<OrderRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [marketEstimate, setMarketEstimate] = useState<{
    key: string;
    contextKey: string;
    quotedQuantity: number;
    status: "loading" | "ready" | "unavailable";
    value: number | null;
    reserveAmount: number | null;
  } | null>(null);
  const [marketDollarQuantityCeiling, setMarketDollarQuantityCeiling] = useState<{
    contextKey: string;
    budget: number;
    quantity: number;
  } | null>(null);
  const [checkingMaxQuantity, setCheckingMaxQuantity] = useState(false);
  const maxRequestContextRef = useRef<{
    portfolioId: string | null;
    symbol: string | null;
    instrumentKind: "STOCK" | "BOND" | "FUTURES" | null;
    side: OrderSide;
  }>({ portfolioId: null, symbol: null, instrumentKind: null, side: "buy" });

  const side = draft?.side ?? localSide;
  const type = draft?.type ?? localType;
  const quantity = draft?.quantity ?? localQuantity;
  const limitPrice = draft?.limitPrice ?? localLimitPrice;
  const setSide = draft?.setSide ?? setLocalSide;
  const setType = draft?.setType ?? setLocalType;
  const setQuantity = draft?.setQuantity ?? setLocalQuantity;
  const setLimitPrice = draft?.setLimitPrice ?? setLocalLimitPrice;
  maxRequestContextRef.current = {
    portfolioId,
    symbol: security?.symbol ?? null,
    instrumentKind: security ? instrumentKindFor(security) : null,
    side,
  };

  // Recalculate against the newly selected portfolio; drop stale preview/confirm.
  // Keep side/type/qty/limit intact.
  useEffect(() => {
    setPreview(null);
    setConfirmOpen(false);
    setError(null);
    setProcessPhase("idle");
    setSubmittedOrder(null);
    setClientKey(null);
    // Intentionally omit setConfirmOpen — only invalidate on portfolio/symbol change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portfolioId, security?.symbol]);

  useEffect(() => {
    onProcessPhaseChange?.(processPhase);
  }, [processPhase, onProcessPhaseChange]);

  const missingPortfolio = !portfolioId;
  const missingSecurity = !security;
  const isBond = security?.instrumentKind === "BOND";
  const isFutures = security?.instrumentKind === "FUTURES";
  const unitLabel = isFutures ? "contracts" : isBond ? "units" : "shares";
  const instrumentKind = instrumentKindFor(security);
  const sideLabel = isFutures ? (side === "buy" ? "Long" : "Short") : side;
  const sessionStatus: MarketSessionStatus =
    marketStatus ?? (marketClosed ? "closed" : "open");
  const disabled =
    mode === "unavailable" ||
    missingSecurity ||
    security?.tradingStatus === "halted" ||
    marketClosed ||
    missingPortfolio ||
    !canTradeSelected;

  const canEnterDollarAmount = side === "buy";
  const isDollarEntry = canEnterDollarAmount && quantityEntryMode === "dollars";
  const futuresContractSize = security?.futures?.contractSize ?? 0;
  const marketEstimateContextKey = type === "market" && portfolioId && security?.symbol
    && mode !== "unavailable" && canTradeSelected
    ? JSON.stringify({
        portfolioId,
        symbol: security.symbol,
        instrumentKind: instrumentKindFor(security),
        contractSize: futuresContractSize,
        positionQuantity: position?.quantity ?? 0,
        side,
        mode,
        securityStatus: security.tradingStatus,
        sessionStatus,
      })
    : null;
  const dollarBudgetKey = isDollarEntry && marketEstimateContextKey
    ? `${marketEstimateContextKey}:${Number(dollarAmount).toFixed(2)}`
    : null;
  useEffect(() => {
    setMarketDollarQuantityCeiling(null);
  }, [dollarBudgetKey, marketEstimateContextKey]);
  const liveEstimatedBuyPrice = marketEstimateContextKey
    && marketEstimate?.contextKey === marketEstimateContextKey
    && marketEstimate.quotedQuantity > 0
    && marketEstimate.value != null
    ? marketEstimate.value / marketEstimate.quotedQuantity / (isFutures ? futuresContractSize || 1 : 1)
    : null;
  const dollarReferencePrice = type === "limit"
    ? Number(limitPrice) || 0
    : liveEstimatedBuyPrice ?? security?.lastPrice ?? 0;
  const dollarBasedQuantity = isDollarEntry
    ? maxAffordableOrderQuantity(
        Number(dollarAmount),
        dollarReferencePrice,
        isFutures,
        futuresContractSize,
        position,
        side,
      )
    : null;
  const matchingMarketDollarCeiling = isDollarEntry
    && marketDollarQuantityCeiling?.contextKey === marketEstimateContextKey
    && marketDollarQuantityCeiling.budget === Number(dollarAmount)
    ? marketDollarQuantityCeiling.quantity
    : null;
  const qty = dollarBasedQuantity == null
    ? Number(quantity)
    : matchingMarketDollarCeiling == null
      ? dollarBasedQuantity
      : Math.min(dollarBasedQuantity, matchingMarketDollarCeiling);
  const marketEstimateInput = useMemo(() => {
    if (
      type !== "market" ||
      !portfolioId ||
      !security?.symbol ||
      mode === "unavailable" ||
      !canTradeSelected ||
      !Number.isInteger(qty) ||
      qty <= 0
    ) {
      return null;
    }
    return {
      portfolioId,
      symbol: security.symbol,
      instrumentKind: instrumentKindFor(security),
      side,
      type: "market" as const,
      quantity: qty,
      limitPrice: null,
    };
  }, [
    type,
    portfolioId,
    security?.symbol,
    security?.instrumentKind,
    mode,
    canTradeSelected,
    qty,
    side,
  ]);
  const marketEstimateKey = marketEstimateInput
    ? JSON.stringify({
        ...marketEstimateInput,
        mode,
        securityStatus: security?.tradingStatus,
        sessionStatus,
      })
    : null;
  const dollarEstimatePending = isDollarEntry && type === "market" && qty > 0
    && (!marketEstimateKey
      || marketEstimate?.key !== marketEstimateKey
      || marketEstimate?.contextKey !== marketEstimateContextKey
      || marketEstimate?.status === "loading");

  // Market-order estimates must use the same current TSE quote as order review.
  // Debounce quantity edits so typing does not send one request per keystroke.
  useEffect(() => {
    if (!marketEstimateInput || !marketEstimateKey || !marketEstimateContextKey) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setMarketEstimate((previous) => {
        const keepPreviousQuote = previous?.contextKey === marketEstimateContextKey
          && previous.value != null;
        return {
          key: marketEstimateKey,
          contextKey: marketEstimateContextKey,
          quotedQuantity: keepPreviousQuote ? previous.quotedQuantity : marketEstimateInput.quantity,
          status: "loading",
          value: keepPreviousQuote ? previous.value : null,
          reserveAmount: keepPreviousQuote ? previous.reserveAmount : null,
        };
      });
      void previewFn({
        data: {
          ...marketEstimateInput,
          portfolioId: requireExplicitPortfolioId(marketEstimateInput.portfolioId),
        },
      })
        .then((next) => {
          if (cancelled) return;
          const quoteUnavailable = next.errors.some((message) =>
            /current TSE order quote is unavailable|no available market liquidity/i.test(message),
          );
          const estimatedReserve = next.reserveAmount ?? next.estimatedValue + next.estimatedFees;
          const dollarBudget = Number(dollarAmount);
          if (
            !quoteUnavailable &&
            dollarBudgetKey != null &&
            Number.isFinite(dollarBudget) &&
            estimatedReserve > dollarBudget
          ) {
            setMarketDollarQuantityCeiling((previous) => {
              const observedMaximum = Math.max(0, marketEstimateInput.quantity - 1);
              return previous?.contextKey === marketEstimateContextKey
                && previous.budget === dollarBudget
                ? { ...previous, quantity: Math.min(previous.quantity, observedMaximum) }
                : {
                    contextKey: marketEstimateContextKey,
                    budget: dollarBudget,
                    quantity: observedMaximum,
                  };
            });
          }
          setMarketEstimate((previous) => {
            const keepPreviousQuote = quoteUnavailable
              && previous?.contextKey === marketEstimateContextKey
              && previous.value != null;
            return {
              key: marketEstimateKey,
              contextKey: marketEstimateContextKey,
              quotedQuantity: keepPreviousQuote
                ? previous.quotedQuantity
                : marketEstimateInput.quantity,
              status: quoteUnavailable ? "unavailable" : "ready",
              value: quoteUnavailable
                ? keepPreviousQuote ? previous.value : null
                : next.estimatedValue,
              reserveAmount: quoteUnavailable
                ? keepPreviousQuote ? previous.reserveAmount : null
                : next.reserveAmount ?? next.estimatedValue + next.estimatedFees,
            };
          });
        })
        .catch(() => {
          if (cancelled) return;
          setMarketEstimate((previous) => {
            const keepPreviousQuote = previous?.contextKey === marketEstimateContextKey
              && previous.value != null;
            return {
              key: marketEstimateKey,
              contextKey: marketEstimateContextKey,
              quotedQuantity: keepPreviousQuote
                ? previous.quotedQuantity
                : marketEstimateInput.quantity,
              status: "unavailable",
              value: keepPreviousQuote ? previous.value : null,
              reserveAmount: keepPreviousQuote ? previous.reserveAmount : null,
            };
          });
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    marketEstimateInput,
    marketEstimateKey,
    marketEstimateContextKey,
    dollarBudgetKey,
    dollarAmount,
    previewFn,
  ]);

  const estimateValue = useMemo(() => {
    if (!Number.isInteger(qty) || qty <= 0 || !security) return null;
    if (type === "limit") {
      const price = Number(limitPrice) || 0;
      return Number((qty * price * (isFutures ? security.futures?.contractSize ?? 1 : 1)).toFixed(2));
    }
    return marketEstimateKey && marketEstimate?.key === marketEstimateKey
      && marketEstimate?.contextKey === marketEstimateContextKey
      && marketEstimate.status === "ready"
      ? marketEstimate.value
      : null;
  }, [
    qty,
    security,
    type,
    limitPrice,
    marketEstimateKey,
    marketEstimateContextKey,
    marketEstimate,
    isFutures,
  ]);
  const estimatePrice = estimateValue == null || !Number.isInteger(qty) || qty <= 0
    ? null
    : type === "limit"
      ? Number(limitPrice) || null
      : estimateValue / qty / (isFutures ? security?.futures?.contractSize ?? 1 : 1);
  const priceForMaxBuy = type === "limit"
    ? Number(limitPrice) || 0
    : estimatePrice ?? security?.lastPrice ?? 0;
  const quotedReservationPerUnit = type === "market"
    && qty > 0
    && marketEstimateKey
    && marketEstimate?.key === marketEstimateKey
    && marketEstimate?.contextKey === marketEstimateContextKey
    && marketEstimate.status === "ready"
    && marketEstimate.reserveAmount != null
    ? marketEstimate.reserveAmount / qty
    : null;
  const maxBuyQuantity = !isFutures && quotedReservationPerUnit != null && quotedReservationPerUnit > 0
    ? Math.floor(buyingPower / quotedReservationPerUnit)
    : maxAffordableShareQuantity(buyingPower, priceForMaxBuy);
  const maxFuturesQuantity = isFutures
    ? maxAffordableFuturesQuantity(buyingPower, priceForMaxBuy, security?.futures?.contractSize ?? 1, position, side)
    : 0;
  const maxDisabled = disabled || checkingMaxQuantity || (isFutures
    ? maxFuturesQuantity < 1
    : side === "buy" ? maxBuyQuantity < 1 : !position || position.quantity < 1);
  const dollarPriceBasisLabel = type === "limit"
    ? "your limit price"
    : liveEstimatedBuyPrice != null
      ? "the estimated buy price"
      : "the last trade while the live estimate loads";
  const dollarEstimateHint = !security || dollarReferencePrice <= 0
    ? `Select a security to estimate whole ${unitLabel}.`
    : !dollarAmount.trim()
      ? (
        <>
          Enter an amount to estimate whole {unitLabel} at ${dollarReferencePrice.toFixed(2)} per {isFutures ? "contract" : isBond ? "unit" : "share"}. No fractional quantities.
        </>
      )
      : qty > 0
        ? (
          <>
            Estimated order: <span className="font-medium text-[var(--terminal-text)]">{qty} whole {unitLabel}</span> at ${dollarReferencePrice.toFixed(2)} per {isFutures ? "contract" : isBond ? "unit" : "share"}, based on {dollarPriceBasisLabel}. {isFutures ? "Includes estimated collateral and fees; remainder stays in buying power." : "Includes estimated fees; remainder stays in buying power."}
          </>
        )
        : isFutures
          ? <>That amount does not cover one whole contract's estimated collateral and fees.</>
          : <>That amount is below the cost of one whole {isBond ? "unit" : "share"} at ${dollarReferencePrice.toFixed(2)}, including fees.</>;

  function changeQuantityEntryMode(nextMode: "quantity" | "dollars") {
    if (nextMode === "dollars") {
      setDollarAmount(Number.isInteger(qty) && qty > 0 && dollarReferencePrice > 0
        ? estimatedWholeOrderBudget(
            qty,
            dollarReferencePrice,
            isFutures,
            futuresContractSize,
            position,
            side,
          ).toFixed(2)
        : "");
    } else {
      setQuantity(String(qty));
    }
    setQuantityEntryMode(nextMode);
  }

  function handleSideChange(nextSide: OrderSide) {
    if (nextSide === "sell" && quantityEntryMode === "dollars") {
      setQuantity(String(qty));
      setQuantityEntryMode("quantity");
    }
    setSide(nextSide);
  }

  function handleDollarAmountChange(value: string) {
    setDollarAmount(value);
    setQuantity(String(maxAffordableOrderQuantity(
      Number(value),
      dollarReferencePrice,
      isFutures,
      futuresContractSize,
      position,
      side,
    )));
  }

  const clientValidation = useMemo(() => {
    if (mode === "unavailable") {
      return { ok: false as const, errors: ["Market connection unavailable"] };
    }
    if (!portfolioId) {
      return { ok: false as const, errors: ["Select a portfolio before trading"] };
    }
    if (!canTradeSelected) {
      return {
        ok: false as const,
        errors: [tradeBlockedReason ?? "This portfolio cannot place orders"],
      };
    }
    if (!security) {
      return { ok: false as const, errors: ["Select a security"] };
    }
    const validation = validateOrderPreview({
      order: {
        portfolioId,
        symbol: security.symbol,
        instrumentKind,
        side,
        type,
        quantity: Number.isFinite(qty) ? qty : NaN,
        limitPrice: type === "limit" ? Number(limitPrice) : null,
      },
      security,
      marketStatus: sessionStatus,
      buyingPower,
      holding: position,
    });
    // The server checks market-order buying power against the live, depth-aware
    // quote. The client only has the security's last price, which can be stale.
    if (type === "market" && side === "buy" && !validation.ok) {
      const errors = validation.errors.filter(
        (message) => message !== "Insufficient buying power for this order",
      );
      if (errors.length !== validation.errors.length) {
        return { ...validation, ok: errors.length === 0, errors };
      }
    }
    return validation;
  }, [
    mode,
    portfolioId,
    canTradeSelected,
    tradeBlockedReason,
    security,
    side,
    type,
    qty,
    limitPrice,
    sessionStatus,
    buyingPower,
    position,
  ]);

  const reviewBlocked = disabled || !clientValidation.ok || dollarEstimatePending;
  const inlineValidationError =
    !clientValidation.ok &&
    portfolioId &&
    canTradeSelected &&
    mode !== "unavailable"
      ? (clientValidation.errors[0] ?? null)
      : null;

  function resetProcess() {
    setProcessPhase("idle");
    setSubmittedOrder(null);
    setError(null);
    setSubmitting(false);
  }

  async function handleMaxQuantity() {
    setError(null);
    if (isDollarEntry) {
      setDollarAmount(buyingPower.toFixed(2));
      setQuantity(String(maxAffordableOrderQuantity(
        buyingPower,
        dollarReferencePrice,
        isFutures,
        futuresContractSize,
        position,
        side,
      )));
      return;
    }
    if (isFutures) {
      setQuantity(String(maxFuturesQuantity));
      return;
    }
    if (side === "buy") {
      setQuantity(String(maxBuyQuantity));
      return;
    }

    const heldQuantity = Math.floor(position?.quantity ?? 0);
    if (!heldQuantity || !portfolioId || !security) return;

    const requestContext = {
      portfolioId,
      symbol: security.symbol,
      instrumentKind: instrumentKindFor(security),
    };
    setCheckingMaxQuantity(true);
    try {
      const available = await previewFn({
        data: {
          portfolioId: requireExplicitPortfolioId(portfolioId),
          symbol: security.symbol,
          instrumentKind: instrumentKindFor(security),
          side: "sell",
          type,
          quantity: heldQuantity,
          limitPrice: type === "limit" ? Number(limitPrice) : null,
        },
      });
      const currentContext = maxRequestContextRef.current;
      if (
        currentContext.portfolioId !== requestContext.portfolioId ||
        currentContext.symbol !== requestContext.symbol ||
        currentContext.instrumentKind !== requestContext.instrumentKind ||
        currentContext.side !== "sell"
      ) {
        return;
      }
      const availableQuantity = available.holdingsAfter == null
        ? heldQuantity
        : Math.max(0, Math.min(heldQuantity, Math.floor(heldQuantity + available.holdingsAfter)));
      setQuantity(String(availableQuantity));
    } catch (err) {
      setError(err instanceof Error ? err.message : `Unable to check available ${unitLabel}`);
    } finally {
      setCheckingMaxQuantity(false);
    }
  }

  async function handlePreview() {
    setError(null);
    setProcessPhase("idle");
    setSubmittedOrder(null);
    if (!portfolioId) {
      setError("Select a portfolio before trading");
      onRequestPortfolioChange?.();
      return;
    }
    if (!security) {
      setError("Select a security");
      return;
    }
    if (!canTradeSelected) {
      setError(tradeBlockedReason ?? "This portfolio cannot place orders");
      return;
    }
    if (!clientValidation.ok) {
      setError(clientValidation.errors[0] ?? "Order is not valid");
      return;
    }
    try {
      const explicitPortfolioId = requireExplicitPortfolioId(portfolioId);
      const nextClientKey = createOrderClientKey();
      setClientKey(nextClientKey);
      const next = await previewFn({
        data: {
          portfolioId: explicitPortfolioId,
          symbol: security.symbol,
          instrumentKind: instrumentKindFor(security),
          side,
          type,
          quantity: qty,
          limitPrice: type === "limit" ? Number(limitPrice) : null,
          clientKey: nextClientKey,
        },
      });
      setPreview(next);
      setConfirmOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to preview order");
    }
  }

  async function handleConfirm() {
    if (!preview?.ok || !portfolioId || !security || submitting) return;
    if (!canTradeSelected) {
      setError(tradeBlockedReason ?? "This portfolio cannot place orders");
      return;
    }
    setSubmitting(true);
    setError(null);
    const startedAt = Date.now();
    try {
      setProcessPhase("processing");
      const explicitPortfolioId = requireExplicitPortfolioId(portfolioId);
      const result = await submitFn({
        data: {
          portfolioId: explicitPortfolioId,
          symbol: security.symbol,
          instrumentKind: instrumentKindFor(security),
          side,
          type,
          quantity: qty,
          limitPrice: type === "limit" ? Number(limitPrice) : null,
          clientKey: clientKey ?? createOrderClientKey(),
        },
      });
      await waitTerminalProcessMin(startedAt, TERMINAL_PROCESS_MOTION.minimumMs);
      if (!result.ok) {
        setError(result.errors.join(". "));
        setProcessPhase("error");
        return;
      }
      setConfirmOpen(false);
      setSubmittedOrder(result.order);
      if (suppressInlineSuccess) {
        setProcessPhase("idle");
        onSubmitted?.({ order: result.order });
        return;
      }
      setProcessPhase("success");
      onSubmitted?.({ order: result.order });
    } catch (err) {
      await waitTerminalProcessMin(startedAt, TERMINAL_PROCESS_MOTION.minimumMs);
      setError(err instanceof Error ? err.message : "Order submission failed");
      setProcessPhase("error");
    } finally {
      setSubmitting(false);
    }
  }

  const successSummary: TerminalProcessSummaryRow[] | undefined = submittedOrder
    ? [
        { label: "Portfolio", value: portfolioLabel ?? "—" },
        { label: "Side", value: isFutures ? (submittedOrder.side === "buy" ? "LONG" : "SHORT") : submittedOrder.side.toUpperCase() },
        { label: "Type", value: submittedOrder.type },
        { label: "Quantity", value: String(submittedOrder.quantity) },
        {
          label: "Status",
          value: submittedOrder.status === "filled" ? "Filled" : submittedOrder.status,
        },
        {
          label: "Est. value",
          value: `$${submittedOrder.estimatedValue.toFixed(2)}`,
        },
        { label: "Order", value: submittedOrder.id, mono: true },
      ]
    : undefined;

  const confirmSummary = preview ? (
    <OrderConfirmSummary
      preview={preview}
      portfolioLabel={portfolioLabel}
      side={side}
      sideLabel={sideLabel}
      instrumentKind={instrumentKind}
      priceLabel={isFutures ? "Est. price/contract" : isBond ? "Est. price/unit" : "Est. price/share"}
      submitting={submitting}
      canConfirm={Boolean(preview.ok && portfolioId && security && canTradeSelected)}
      onBack={() => setConfirmOpen(false)}
      onConfirm={() => void handleConfirm()}
    />
  ) : null;

  const shellClass = cn(
    "rounded-lg border border-[var(--terminal-border)] bg-[var(--terminal-surface)] p-4",
    className,
  );

  if (processPhase === "processing") {
    return (
      <div className={shellClass}>
        <TerminalProcessProcessing
          label={isFutures ? `Submitting ${sideLabel.toLowerCase()} order…` : `Submitting ${side} order…`}
        />
      </div>
    );
  }

  if (processPhase === "success" && submittedOrder && !suppressInlineSuccess) {
    return (
      <div className={shellClass}>
        <TerminalProcessResult
          kind={submittedOrder.status === "filled" ? "success" : "pending"}
          title={
            submittedOrder.status === "filled" ? "Order filled" : "Order accepted"
          }
          summary={successSummary}
          onDone={resetProcess}
          onSecondary={resetProcess}
          secondaryLabel="New order"
          liveMessage={
            submittedOrder.status === "filled"
              ? `Order filled. ${submittedOrder.quantity} ${submittedOrder.symbol}.`
              : `Order accepted. ${submittedOrder.id}.`
          }
        />
      </div>
    );
  }

  if (processPhase === "error" && error) {
    return (
      <div className={shellClass}>
        <TerminalProcessError
          title="Order failed"
          message={error}
          onRetry={() => {
            setProcessPhase("idle");
            setError(null);
            setConfirmOpen(true);
          }}
          onEdit={() => {
            setProcessPhase("idle");
            setError(null);
            setConfirmOpen(false);
            setPreview(null);
          }}
        />
      </div>
    );
  }

  if (confirmPresentation === "inline" && confirmOpen) {
    return (
      <div className={shellClass}>
        <div className="space-y-1">
          <h2 className="text-[15px] font-medium text-[var(--terminal-text)]">Review order</h2>
          <p className="text-[12px] text-[var(--terminal-muted)]">
            Confirm this {side} of {security?.symbol ?? "—"} before submitting.
          </p>
        </div>
        {error ? (
          <p className="mt-3 text-[12px] text-[var(--terminal-red)]" role="alert">
            {error}
          </p>
        ) : null}
        <div className="mt-4">{confirmSummary}</div>
      </div>
    );
  }

  return (
    <div className={shellClass}>
      {!hidePortfolioControl ? (
        <div className={cn(compact ? "mb-2 space-y-1.5" : "space-y-2")}>
          {!compact ? (
            <h2 className="text-[13px] font-medium tracking-wide text-[var(--terminal-muted)]">
              Order
            </h2>
          ) : null}
          {onRequestPortfolioChange ? (
            <SecurityPortfolioTrigger
              label={portfolioLabel ?? null}
              onClick={onRequestPortfolioChange}
              compact={compact}
            />
          ) : portfolioLabel ? (
            <p className="text-[12px] text-[var(--terminal-text)]">
              Trading from <span className="font-medium">{portfolioLabel}</span>
            </p>
          ) : (
            <p className="text-[12px] text-[var(--terminal-red)]">Choose a portfolio</p>
          )}
        </div>
      ) : null}

      <AnimatedSegmentedControl
        ariaLabel="Trade side"
        className={cn(
          "rounded-md bg-[var(--terminal-surface-2)]",
          hidePortfolioControl ? "mt-0" : "mt-3",
        )}
        indicatorClassName={
          side === "buy" ? "bg-[var(--terminal-green-fill)]" : "bg-[var(--terminal-red-fill)]"
        }
        options={[
          { value: "buy", label: isFutures ? "Long" : "Buy", activeTextClassName: "text-[var(--terminal-green-foreground)]", disabled: checkingMaxQuantity },
          {
            value: "sell",
            label: isFutures ? "Short" : "Sell",
            activeTextClassName: "text-[var(--terminal-red-foreground)]",
            disabled: checkingMaxQuantity,
          },
        ]}
        value={side}
        onValueChange={handleSideChange}
      />

      <AnimatedSegmentedControl
        ariaLabel="Order type"
        className="mt-3 rounded-md bg-[var(--terminal-surface-2)]"
        indicatorClassName="bg-[var(--terminal-bg)]"
        options={[
          { value: "market", label: "Market", activeTextClassName: "text-[var(--terminal-text)]" },
          { value: "limit", label: "Limit", activeTextClassName: "text-[var(--terminal-text)]" },
        ]}
        value={type}
        onValueChange={setType}
      />

      <div className="mt-4">
        <div className="flex items-center justify-between text-[12px] text-[var(--terminal-muted)]">
          {canEnterDollarAmount ? (
            <AnimatedSegmentedControl
              ariaLabel="Order quantity entry mode"
              className="w-36 rounded-full bg-[var(--terminal-surface-2)]"
              indicatorClassName="bg-[var(--terminal-bg)]"
              options={[
                {
                  value: "quantity",
                  label: isFutures ? "Contracts" : isBond ? "Units" : "Shares",
                  activeTextClassName: "text-[var(--terminal-text)]",
                },
                {
                  value: "dollars",
                  label: "Dollars",
                  activeTextClassName: "text-[var(--terminal-text)]",
                },
              ]}
              value={quantityEntryMode}
              onValueChange={changeQuantityEntryMode}
            />
          ) : (
            <span>{isFutures ? "Contracts" : isBond ? "Units" : "Shares"}</span>
          )}
          <button
            type="button"
            disabled={maxDisabled}
            onClick={() => void handleMaxQuantity()}
            aria-label={isDollarEntry
              ? "Set maximum affordable dollar amount"
              : side === "buy"
              ? `Set maximum affordable ${isFutures ? "contracts" : isBond ? "bond units" : "shares"}`
              : isFutures
                ? "Set maximum affordable short position"
                : `Set maximum available ${isBond ? "bond units" : "shares"} to sell`}
            className="rounded-full px-2 py-1 text-[11px] font-medium text-[var(--terminal-green)] transition-colors hover:bg-[var(--terminal-green)]/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {checkingMaxQuantity ? "Checking…" : "Max"}
          </button>
        </div>
        {isDollarEntry ? (
          <>
            <div className="relative mt-1.5">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[15px] text-[var(--terminal-muted)]">
                $
              </span>
              <input
                type="number"
                min={0}
                step={0.01}
                inputMode="decimal"
                value={dollarAmount}
                aria-label="Dollar amount"
                onChange={(event) => handleDollarAmountChange(event.target.value)}
                className="min-h-11 w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] py-2.5 pl-7 pr-3 text-[15px] tabular-nums text-[var(--terminal-text)] outline-none focus:border-[var(--terminal-green)]"
              />
            </div>
            <p
              className="mt-1.5 text-[11px] leading-relaxed text-[var(--terminal-muted)]"
              aria-live="polite"
            >
              {dollarEstimateHint}
            </p>
            {dollarEstimatePending ? (
              <p className="mt-1 text-[11px] text-[var(--terminal-muted)]" aria-live="polite">
                Checking the live buy estimate before review…
              </p>
            ) : null}
          </>
        ) : (
          <input
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={quantity}
            aria-label={isFutures ? "Contracts" : isBond ? "Units" : "Shares"}
            onChange={(e) => setQuantity(e.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 py-2.5 text-[15px] tabular-nums text-[var(--terminal-text)] outline-none focus:border-[var(--terminal-green)]"
          />
        )}
      </div>

      <div
        className="trade-mode-reveal"
        data-open={type === "limit"}
        aria-hidden={type !== "limit"}
      >
        <div>
          <label className="block text-[12px] text-[var(--terminal-muted)]">
            Limit price
            <input
              type="number"
              min={0}
              step={0.01}
              inputMode="decimal"
              value={limitPrice}
              disabled={type !== "limit"}
              tabIndex={type === "limit" ? 0 : -1}
              onChange={(e) => setLimitPrice(e.target.value)}
              className="mt-1.5 min-h-11 w-full rounded-md border border-[var(--terminal-border)] bg-[var(--terminal-bg)] px-3 py-2.5 text-[15px] tabular-nums text-[var(--terminal-text)] outline-none focus:border-[var(--terminal-green)]"
            />
          </label>
        </div>
      </div>

      <div className="mt-4 space-y-1.5 text-[12px] text-[var(--terminal-muted)]">
        <div className="flex justify-between">
          <span>{isFutures ? "Est. price/contract" : isBond ? "Est. price/unit" : "Est. price/share"}</span>
          <MoneyValue value={estimatePrice} asPrice size="sm" />
        </div>
        <div className="flex justify-between">
          <span>Est. value</span>
          <div className="flex items-center gap-2">
            {type === "market" && marketEstimateKey && marketEstimate?.key !== marketEstimateKey ? (
              <span className="text-[11px]">Updating…</span>
            ) : null}
            {type === "market" && marketEstimate?.key === marketEstimateKey
              && marketEstimate.status === "unavailable" ? (
              <span className="text-[11px]">Quote unavailable</span>
            ) : null}
            <MoneyValue value={estimateValue} size="sm" />
          </div>
        </div>
        <div className="flex justify-between">
          <span>Buying power</span>
          <MoneyValue value={buyingPower} size="sm" />
        </div>
        <div className="flex justify-between">
          <span>{isFutures ? "Contracts held" : isBond ? "Units held" : "Shares held"}</span>
          <span className="tabular-nums text-[var(--terminal-text)]">
            {position ? isFutures ? Math.abs(position.quantity) : position.quantity : 0}
          </span>
        </div>
      </div>

      {disabled ? (
        <p className="mt-3 text-[12px] text-[var(--terminal-red)]">
          {mode === "unavailable"
            ? "Market connection unavailable"
            : missingSecurity
              ? "Select a security to review an order"
              : security?.tradingStatus === "halted"
                ? "Security is halted"
                : marketClosed
                  ? "Market is closed"
                  : missingPortfolio
                    ? "Choose a portfolio to review an order"
                    : (tradeBlockedReason ?? "Trading is not available for this portfolio")}
        </p>
      ) : inlineValidationError ? (
        <p className="mt-3 text-[12px] text-[var(--terminal-red)]" role="alert">
          {inlineValidationError}
        </p>
      ) : null}

      {error ? (
        <p className="mt-3 text-[12px] text-[var(--terminal-red)]" role="alert">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        disabled={reviewBlocked || submitting}
        onClick={() => void handlePreview()}
        className={cn(
          "mt-4 min-h-11 w-full rounded-md text-[14px] font-medium capitalize transition-colors duration-200 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-40",
          side === "buy"
            ? "bg-[var(--terminal-green-fill)] text-[var(--terminal-green-foreground)]"
            : "bg-[var(--terminal-red-fill)] text-[var(--terminal-red-foreground)]",
        )}
      >
        Review {isFutures ? sideLabel : side}
      </button>

      {confirmPresentation === "dialog" ? (
        <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <DialogContent className="z-[140] border-[var(--terminal-border)] bg-[var(--terminal-surface)] text-[var(--terminal-text)] sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Confirm order</DialogTitle>
              <DialogDescription className="text-[var(--terminal-muted)]">
                Review this {sideLabel.toLowerCase()} order for {security?.symbol ?? "—"} before submitting.
              </DialogDescription>
            </DialogHeader>
            {confirmSummary}
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

function OrderConfirmSummary({
  preview,
  portfolioLabel,
  side,
  sideLabel,
  instrumentKind,
  priceLabel,
  submitting,
  canConfirm,
  onBack,
  onConfirm,
}: {
  preview: OrderPreviewResult;
  portfolioLabel?: string | null;
  side: OrderSide;
  sideLabel: string;
  instrumentKind: "STOCK" | "BOND" | "FUTURES";
  priceLabel: string;
  submitting: boolean;
  canConfirm: boolean;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const estimatedBuyTotal = preview.estimatedValue + preview.estimatedFees;
  const reserveAmount = preview.reserveAmount ?? estimatedBuyTotal;
  const buyingPowerAvailable = preview.buyingPowerAfter == null
    ? null
    : preview.buyingPowerAfter + reserveAmount;
  const isFutures = instrumentKind === "FUTURES";
  const showMarketReserveDetails = !isFutures && preview.side === "buy"
    && preview.type === "market"
    && reserveAmount > estimatedBuyTotal + 0.005;
  const estimatedPrice = preview.quantity > 0
    ? preview.estimatedValue / preview.quantity / (isFutures ? preview.contractSize ?? 1 : 1)
    : null;

  return (
    <div className="space-y-4">
      <div className="space-y-2 text-[13px]">
        <Row label="Portfolio" value={portfolioLabel ?? "—"} />
        <Row label="Side" value={sideLabel.toUpperCase()} />
        <Row label="Type" value={preview.type} />
        <Row label="Quantity" value={`${preview.quantity}${isFutures ? " contracts" : ""}`} />
        {preview.limitPrice != null ? (
          <Row label="Limit" value={<MoneyValue value={preview.limitPrice} asPrice size="sm" />} />
        ) : null}
        <Row
          label={priceLabel}
          value={<MoneyValue value={estimatedPrice} asPrice size="sm" />}
        />
        <Row label="Est. value" value={<MoneyValue value={preview.estimatedValue} size="sm" />} />
        <Row
          label={`RMA fee (${TERMINAL_TRADING_FEE_LABEL})`}
          value={<MoneyValue value={preview.estimatedPlatformFee} size="sm" />}
        />
        <Row
          label={isFutures
            ? "Cash held for collateral and fees"
            : preview.side === "buy" ? (preview.type === "limit" ? "Cash reserved at placement" : "Estimated total") : "Estimated net proceeds"}
          value={<MoneyValue value={isFutures ? reserveAmount : preview.side === "buy" ? estimatedBuyTotal : preview.estimatedValue - preview.estimatedFees} size="sm" />}
        />
        {isFutures ? (
          <p className="text-[12px] text-[var(--terminal-muted)]">
            RMA holds full-notional collateral for open contracts, plus the RMA trading fee.
          </p>
        ) : null}
        {showMarketReserveDetails ? (
          <>
            <Row
              label="Cash held at placement"
              value={<MoneyValue value={reserveAmount} size="sm" />}
            />
            {buyingPowerAvailable != null ? (
              <Row
                label="Buying power available"
                value={<MoneyValue value={buyingPowerAvailable} size="sm" />}
              />
            ) : null}
            <p className="text-[12px] text-[var(--terminal-muted)]">
              Market orders reserve enough to cover the highest visible price needed to fill the full order.
            </p>
          </>
        ) : null}
        {preview.warnings.map((w) => (
          <p key={w} className="text-[12px] text-[var(--terminal-muted)]">
            {w}
          </p>
        ))}
        {preview.errors.map((e) => (
          <p key={e} className="text-[12px] text-[var(--terminal-red)]">
            {e}
          </p>
        ))}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          className="min-h-11 rounded-md border border-[var(--terminal-border)] px-4 text-[13px] sm:min-w-[5.5rem]"
          onClick={onBack}
        >
          Back
        </button>
        <button
          type="button"
          disabled={!canConfirm || submitting}
          onClick={onConfirm}
          className={cn(
            "min-h-11 rounded-md px-4 text-[13px] font-medium transition-colors duration-200 motion-reduce:transition-none disabled:opacity-40 sm:min-w-[8rem]",
            side === "buy"
              ? "bg-[var(--terminal-green-fill)] text-[var(--terminal-green-foreground)]"
              : "bg-[var(--terminal-red-fill)] text-[var(--terminal-red-foreground)]",
          )}
        >
          {submitting ? "Submitting…" : "Confirm order"}
        </button>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-[var(--terminal-muted)]">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
