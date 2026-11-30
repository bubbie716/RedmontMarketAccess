import type {
  Holding,
  MarketSessionStatus,
  OrderPreviewInput,
  OrderPreviewResult,
  SecurityDetail,
  SecurityTradingStatus,
} from "@/lib/terminal/types";
import { estimateTerminalTradingFee } from "@/lib/terminal/trading-fees";
import {
  isTseDailyMaintenanceWindow,
  TSE_DAILY_MAINTENANCE_MESSAGE,
} from "@/lib/terminal/trading-hours";

export function estimateOrderValue(
  quantity: number,
  price: number,
): {
  estimatedValue: number;
  estimatedPlatformFee: number;
  estimatedMarketFee: number;
  estimatedFees: number;
} {
  const estimatedValue = Number((quantity * price).toFixed(2));
  const estimatedPlatformFee = estimateTerminalTradingFee(estimatedValue);
  const estimatedMarketFee = 0;
  const estimatedFees = estimatedPlatformFee;
  return { estimatedValue, estimatedPlatformFee, estimatedMarketFee, estimatedFees };
}

export function validateOrderPreview(input: {
  order: OrderPreviewInput;
  security: SecurityDetail | null;
  marketStatus: MarketSessionStatus;
  buyingPower: number;
  holding: Holding | null;
}): OrderPreviewResult {
  const { order, security, marketStatus, buyingPower, holding } = input;
  const isFutures = security?.instrumentKind === "FUTURES";
  const unitLabel = isFutures ? "contract" : security?.instrumentKind === "BOND" ? "bond unit" : "share";
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!order.portfolioId?.trim()) {
    return {
      ok: false,
      portfolioId: "",
      symbol: order.symbol,
      side: order.side,
      type: order.type,
      quantity: order.quantity,
      limitPrice: order.limitPrice ?? null,
      estimatedValue: 0,
      estimatedPlatformFee: 0,
      estimatedMarketFee: 0,
      estimatedFees: 0,
      buyingPowerAfter: null,
      holdingsAfter: null,
      warnings,
      errors: ["Portfolio is required"],
    };
  }

  if (!security) {
    return {
      ok: false,
      portfolioId: order.portfolioId,
      symbol: order.symbol,
      side: order.side,
      type: order.type,
      quantity: order.quantity,
      limitPrice: order.limitPrice ?? null,
      estimatedValue: 0,
      estimatedPlatformFee: 0,
      estimatedMarketFee: 0,
      estimatedFees: 0,
      buyingPowerAfter: null,
      holdingsAfter: null,
      warnings,
      errors: ["Unknown symbol"],
    };
  }

  if (!(order.quantity > 0) || !Number.isFinite(order.quantity)) {
    errors.push(`Enter a valid ${unitLabel} quantity`);
  }
  if (!Number.isInteger(order.quantity)) {
    errors.push(`${unitLabel[0]?.toUpperCase()}${unitLabel.slice(1)} quantity must be a whole number`);
  }

  if (order.type === "limit") {
    if (order.limitPrice == null || !(order.limitPrice > 0)) {
      errors.push("Enter a valid limit price");
    }
  }

  if (security.tradingStatus === "halted") {
    errors.push("This security is halted and cannot be traded");
  } else if (security.tradingStatus === "unavailable") {
    errors.push("Market data is unavailable for this security");
  } else if (security.tradingStatus === "delayed") {
    warnings.push("Quotes for this security are delayed");
  }

  if (marketStatus === "closed" || marketStatus === "holiday") {
    errors.push("The market is closed");
  } else if (marketStatus === "pre_market" || marketStatus === "after_hours") {
    warnings.push("Orders placed outside regular hours may not fill until the next session");
  }
  if (isTseDailyMaintenanceWindow()) {
    errors.push(TSE_DAILY_MAINTENANCE_MESSAGE);
  }

  const refPrice =
    order.type === "limit" && order.limitPrice && order.limitPrice > 0
      ? order.limitPrice
      : security.lastPrice;
  const multiplier = isFutures ? security?.futures?.contractSize ?? 0 : 1;
  if (isFutures && !(multiplier > 0)) {
    errors.push("TSE has not provided the contract size for this futures contract");
  }
  const { estimatedValue, estimatedPlatformFee, estimatedMarketFee, estimatedFees } =
    estimateOrderValue(order.quantity * (isFutures ? multiplier : 1), refPrice);
  const totalDebit = estimatedValue + estimatedFees;

  let buyingPowerAfter: number | null = buyingPower;
  let holdingsAfter: number | null = holding?.quantity ?? 0;

  if (isFutures) {
    const currentQuantity = holding?.quantity ?? 0;
    const direction = order.side === "buy" ? 1 : -1;
    const nextQuantity = currentQuantity + direction * order.quantity;
    const isClosingSide = currentQuantity !== 0 && Math.sign(currentQuantity) !== direction;
    const closeContracts = isClosingSide ? Math.min(Math.abs(currentQuantity), order.quantity) : 0;
    const additionalContracts = order.quantity - closeContracts;
    const releasedCollateral = holding?.reservedMargin && Math.abs(currentQuantity) > 0
      ? holding.reservedMargin * (closeContracts / Math.abs(currentQuantity))
      : 0;
    const collateral = additionalContracts * refPrice * multiplier;
    const requiredCash = collateral + estimatedFees;
    if (requiredCash > buyingPower) {
      errors.push("Insufficient buying power for full futures collateral and fees");
    }
    if (security.futures?.tickSize && order.type === "limit") {
      const ticks = (order.limitPrice ?? 0) / security.futures.tickSize;
      if (Math.abs(ticks - Math.round(ticks)) > 1e-7) {
        errors.push(`Limit price must be in increments of $${security.futures.tickSize}`);
      }
    }
    buyingPowerAfter = Number((buyingPower - requiredCash + releasedCollateral).toFixed(2));
    holdingsAfter = nextQuantity;
    warnings.push("RMA reserves the full contract value plus the trading fee while the position is open.");
  } else if (order.side === "buy") {
    if (totalDebit > buyingPower) {
      errors.push("Insufficient buying power for this order");
    }
    buyingPowerAfter = Number((buyingPower - totalDebit).toFixed(2));
    holdingsAfter = (holding?.quantity ?? 0) + order.quantity;
  } else {
    const owned = holding?.quantity ?? 0;
    if (order.quantity > owned) {
      errors.push(security.instrumentKind === "BOND"
        ? "You do not hold enough bond units to sell"
        : "You do not hold enough shares to sell");
    }
    buyingPowerAfter = Number((buyingPower + estimatedValue - estimatedFees).toFixed(2));
    holdingsAfter = owned - order.quantity;
  }

  return {
    ok: errors.length === 0,
    portfolioId: order.portfolioId,
    symbol: security.symbol,
    side: order.side,
    type: order.type,
    quantity: order.quantity,
    limitPrice: order.type === "limit" ? (order.limitPrice ?? null) : null,
    estimatedValue,
    estimatedPlatformFee,
    estimatedMarketFee,
    estimatedFees,
    buyingPowerAfter,
    holdingsAfter,
    warnings,
    errors,
  };
}

export function tradingStatusLabel(status: SecurityTradingStatus): string {
  switch (status) {
    case "trading":
      return "Trading";
    case "halted":
      return "Halted";
    case "delayed":
      return "Delayed";
    case "unavailable":
      return "Unavailable";
  }
}
