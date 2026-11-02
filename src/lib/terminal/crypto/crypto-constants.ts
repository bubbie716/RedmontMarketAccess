/**
 * Launch asset constants and derived bonding-curve rates for Redmont Market Access crypto.
 *
 * Curve model (NVA / VLT):
 *   P(q) = P0 + k q
 *   L(q) = P0 q + ½ k q²   (required protected reserve liability)
 *
 * Calibration (approved product decision — recalibrated for lower prelaunch volatility):
 *   Gross launch purchase G = $100
 *   Historical calibration fee = 1.00% → net to curve N = $99
 *   At q₀ = 0, choose k so marginal price rises by the target impact:
 *     P₁ = P0 · (1 + impact)
 *     ΔP = P₁ − P0
 *     From L(Δq) = N and P(Δq) = P₁:
 *       k = (P0 · ΔP + ½ ΔP²) / N
 *
 * Targets:
 *   NVA ≈ +0.10% per $100 gross from launch
 *   VLT ≈ +0.25% per $100 gross from launch
 *
 * The fee charged on orders is now 2.50%; the historical calibration input stays fixed so
 * changing the brokerage fee does not silently reprice an existing coin market.
 * Rates are derived at module load via Decimal math — never hand-picked approximations.
 */

import { Prisma } from "@prisma/client";
import { TERMINAL_TRADING_FEE_BPS } from "@/lib/terminal/trading-fees";
import { d, type CryptoDecimal } from "./crypto-decimal";
import type { CryptoAssetSymbol } from "./crypto-symbols";

export type { CryptoAssetSymbol } from "./crypto-symbols";
export { LAUNCH_ASSET_SYMBOLS } from "./crypto-symbols";

const Decimal = Prisma.Decimal;

export const CRYPTO_LAUNCH_GROSS = d("100");
export const BONDING_CURVE_TOTAL_FEE_BPS = TERMINAL_TRADING_FEE_BPS;
export const BONDING_CURVE_REVENUE_FEE_BPS = Math.round(TERMINAL_TRADING_FEE_BPS * 0.75);
export const BONDING_CURVE_STABILIZATION_FEE_BPS =
  TERMINAL_TRADING_FEE_BPS - BONDING_CURVE_REVENUE_FEE_BPS;
export const RMFC_CONVERSION_FEE_BPS = TERMINAL_TRADING_FEE_BPS;
const BONDING_CURVE_CALIBRATION_FEE_BPS = 100;

/** Authoritative $100-launch calibration targets (percent). */
export const NVA_TARGET_IMPACT_PERCENT = "0.10";
export const VLT_TARGET_IMPACT_PERCENT = "0.25";

export type CryptoAssetConfig = {
  symbol: CryptoAssetSymbol;
  displayName: string;
  kind: "STABLE" | "BONDING_CURVE";
  /** Seed status written by foundation helpers — go-live migration activates launch symbols. */
  phase1Status: "DRAFT";
  maxSupply: CryptoDecimal | null;
  pegOrStartingPrice: CryptoDecimal;
  curveRate: CryptoDecimal | null;
  quantityPrecision: number;
  displayPrecision: number;
  totalFeeBps: number;
  revenueFeeBps: number;
  stabilizationFeeBps: number;
  /** Fixed seed primary keys for idempotent SQL/app seeding. */
  seedAssetId: string;
  seedMarketStateId: string;
  /** Human-readable sensitivity for ops desk (null for stable). */
  sensitivityLabel: string | null;
};

/**
 * Derive linear bonding-curve rate k from launch gross spend and target price impact.
 * Proves the calibration mathematically; callers should assert the resulting impact in tests.
 */
export function deriveBondingCurveRate(input: {
  startingPrice: CryptoDecimal | string;
  /** Percent impact, e.g. 0.25 for +0.25%. */
  targetImpactPercent: CryptoDecimal | string;
  grossFlorins?: CryptoDecimal | string;
  totalFeeBps?: number;
}): CryptoDecimal {
  const p0 = d(input.startingPrice);
  const impact = d(input.targetImpactPercent).div(100);
  const gross = d(input.grossFlorins ?? CRYPTO_LAUNCH_GROSS);
  const feeBps = input.totalFeeBps ?? BONDING_CURVE_TOTAL_FEE_BPS;
  const net = gross.minus(gross.mul(feeBps).div(10_000));
  if (!p0.greaterThan(0) || !net.greaterThan(0) || !impact.greaterThan(0)) {
    throw new Error("Invalid bonding-curve calibration inputs");
  }
  const p1 = p0.mul(d("1").plus(impact));
  const deltaP = p1.minus(p0);
  // k = (P0·ΔP + ½·ΔP²) / N
  return p0.mul(deltaP).plus(deltaP.mul(deltaP).mul("0.5")).div(net);
}

export const NVA_CURVE_RATE = deriveBondingCurveRate({
  startingPrice: "5",
  targetImpactPercent: NVA_TARGET_IMPACT_PERCENT,
  totalFeeBps: BONDING_CURVE_CALIBRATION_FEE_BPS,
});

export const VLT_CURVE_RATE = deriveBondingCurveRate({
  startingPrice: "0.1",
  targetImpactPercent: VLT_TARGET_IMPACT_PERCENT,
  totalFeeBps: BONDING_CURVE_CALIBRATION_FEE_BPS,
});

export const CRYPTO_ASSET_CONFIGS: Record<CryptoAssetSymbol, CryptoAssetConfig> = {
  RMFC: {
    symbol: "RMFC",
    displayName: "Redmont Dollar Coin",
    kind: "STABLE",
    phase1Status: "DRAFT",
    maxSupply: null,
    pegOrStartingPrice: d("1"),
    curveRate: null,
    quantityPrecision: 8,
    displayPrecision: 8,
    totalFeeBps: RMFC_CONVERSION_FEE_BPS,
    revenueFeeBps: RMFC_CONVERSION_FEE_BPS,
    stabilizationFeeBps: 0,
    seedAssetId: "tca_npfc",
    seedMarketStateId: "tcms_npfc",
    sensitivityLabel: "Stable $1.00 peg",
  },
  NVA: {
    symbol: "NVA",
    displayName: "Nova Coin",
    kind: "BONDING_CURVE",
    phase1Status: "DRAFT",
    maxSupply: d("1000000"),
    pegOrStartingPrice: d("5"),
    curveRate: NVA_CURVE_RATE,
    quantityPrecision: 8,
    displayPrecision: 8,
    totalFeeBps: BONDING_CURVE_TOTAL_FEE_BPS,
    revenueFeeBps: BONDING_CURVE_REVENUE_FEE_BPS,
    stabilizationFeeBps: BONDING_CURVE_STABILIZATION_FEE_BPS,
    seedAssetId: "tca_nva",
    seedMarketStateId: "tcms_nva",
    sensitivityLabel: `≈ +${NVA_TARGET_IMPACT_PERCENT}% per $100 from launch`,
  },
  VLT: {
    symbol: "VLT",
    displayName: "Volt Coin",
    kind: "BONDING_CURVE",
    phase1Status: "DRAFT",
    maxSupply: d("10000000"),
    pegOrStartingPrice: d("0.1"),
    curveRate: VLT_CURVE_RATE,
    quantityPrecision: 8,
    displayPrecision: 8,
    totalFeeBps: BONDING_CURVE_TOTAL_FEE_BPS,
    revenueFeeBps: BONDING_CURVE_REVENUE_FEE_BPS,
    stabilizationFeeBps: BONDING_CURVE_STABILIZATION_FEE_BPS,
    seedAssetId: "tca_vlt",
    seedMarketStateId: "tcms_vlt",
    sensitivityLabel: `≈ +${VLT_TARGET_IMPACT_PERCENT}% per $100 from launch`,
  },
};

/** High-precision string forms for SQL seed / docs (18 dp curve rate). */
export function curveRateSeedString(rate: CryptoDecimal): string {
  return rate.toDecimalPlaces(18, Decimal.ROUND_HALF_UP).toFixed(18);
}

/** True when a DB curve rate matches the authoritative application constant (18 dp). */
export function curveRatesMatch(
  dbRate: CryptoDecimal | string | null | undefined,
  authoritative: CryptoDecimal | null,
): boolean {
  if (authoritative == null) return dbRate == null || String(dbRate).trim() === "";
  if (dbRate == null || String(dbRate).trim() === "") return false;
  return curveRateSeedString(d(dbRate)) === curveRateSeedString(authoritative);
}
