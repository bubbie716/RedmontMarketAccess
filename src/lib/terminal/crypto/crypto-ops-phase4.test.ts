/**
 * Phase 4 crypto operations — focused unit / source-contract tests.
 * No live mutations; DB-dependent paths are covered by skipped concurrency stubs.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import {
  isLifecycleTransitionAllowed,
  listAllowedLifecycleTransitions,
  resolveLifecycleTransition,
  transitionRequiresRobinhoodAdmin,
  assertActorMayPerformLifecycleTransition,
} from "./crypto-lifecycle.service";
import {
  evaluateActivationReadiness,
  finalizeReadiness,
} from "./crypto-activation-readiness.service";
import {
  checkAssetMarketInvariants,
  fingerprintIssue,
} from "./crypto-reconciliation.service";
import { CryptoOpsError } from "./crypto-ops-errors";
import { d } from "./crypto-decimal";
import { CRYPTO_ASSET_CONFIGS } from "./crypto-constants";
import { floorToIntervalStart } from "./crypto-candle-rollup.service";
import type { RobinhoodUser } from "@/lib/auth/types";

function read(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function mockUser(tags: string[]): RobinhoodUser {
  return {
    id: "user_test",
    discordId: "d1",
    discordUsername: "tester",
    minecraftUsername: "tester",
    tags,
  } as unknown as RobinhoodUser;
}

describe("crypto lifecycle transitions", () => {
  it("allows the Phase 4 transition matrix and rejects others", () => {
    const allowed = listAllowedLifecycleTransitions();
    assert.equal(allowed.length, 9);
    assert.ok(isLifecycleTransitionAllowed("DRAFT", "ACTIVE"));
    assert.ok(isLifecycleTransitionAllowed("ACTIVE", "HALTED"));
    assert.ok(isLifecycleTransitionAllowed("REDEMPTION_ONLY", "CLOSED"));
    assert.equal(isLifecycleTransitionAllowed("CLOSED", "ACTIVE"), false);
    assert.equal(isLifecycleTransitionAllowed("DRAFT", "HALTED"), false);
    assert.equal(isLifecycleTransitionAllowed("ACTIVE", "CLOSED"), false);
    assert.equal(resolveLifecycleTransition("HALTED", "ACTIVE"), "HALTED_TO_ACTIVE");
  });

  it("requires the single Redmont Market Access admin for every lifecycle transition", () => {
    for (const transition of [
      "DRAFT_TO_ACTIVE",
      "DRAFT_TO_CLOSED",
      "ACTIVE_TO_HALTED",
      "ACTIVE_TO_REDEMPTION_ONLY",
      "HALTED_TO_REDEMPTION_ONLY",
      "HALTED_TO_ACTIVE",
      "REDEMPTION_ONLY_TO_ACTIVE",
      "REDEMPTION_ONLY_TO_HALTED",
      "REDEMPTION_ONLY_TO_CLOSED",
    ] as const) {
      assert.equal(transitionRequiresRobinhoodAdmin(transition), true);
    }
  });

  it("enforces permission matrix for actors", () => {
    const admin = mockUser(["robinhood_admin"]);
    const ordinaryUser = mockUser([]);

    assert.doesNotThrow(() => assertActorMayPerformLifecycleTransition(admin, "DRAFT_TO_ACTIVE"));
    assert.doesNotThrow(() => assertActorMayPerformLifecycleTransition(admin, "ACTIVE_TO_HALTED"));
    assert.throws(
      () => assertActorMayPerformLifecycleTransition(ordinaryUser, "ACTIVE_TO_HALTED"),
      (e: unknown) => e instanceof CryptoOpsError && e.code === "FORBIDDEN",
    );
  });
});

describe("crypto activation readiness", () => {
  it("blocks when critical checklist items fail (skipDb)", async () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    const prevSecret = process.env.ROBINHOOD_CRYPTO_QUOTE_SECRET;
    delete process.env.ROBINHOOD_CRYPTO_QUOTE_SECRET;
    try {
      const readiness = await evaluateActivationReadiness("NVA", { skipDb: true });
      assert.equal(readiness.allPassed, false);
      const quote = readiness.items.find((i) => i.key === "quote_secret");
      assert.ok(quote);
      assert.equal(quote!.passed, false);
    } finally {
      process.env.NODE_ENV = prev;
      if (prevSecret === undefined) delete process.env.ROBINHOOD_CRYPTO_QUOTE_SECRET;
      else process.env.ROBINHOOD_CRYPTO_QUOTE_SECRET = prevSecret;
    }
  });

  it("finalizeReadiness ignores INFO failures", () => {
    const result = finalizeReadiness({
      symbol: "RMFC",
      items: [
        {
          key: "a",
          label: "a",
          passed: true,
          detail: "",
          severity: "CRITICAL",
        },
        {
          key: "b",
          label: "b",
          passed: false,
          detail: "",
          severity: "INFO",
        },
      ],
    });
    assert.equal(result.allPassed, true);
  });
});

describe("crypto reconciliation invariants", () => {
  function fakeAsset(overrides: {
    symbol: "RMFC" | "NVA" | "VLT";
    circulating: string;
    treasury: string;
    reserve: string;
    price?: string;
  }) {
    const cfg = CRYPTO_ASSET_CONFIGS[overrides.symbol];
    return {
      id: `asset_${overrides.symbol}`,
      symbol: overrides.symbol,
      displayName: cfg.displayName,
      kind: cfg.kind,
      status: "DRAFT" as const,
      version: 0,
      maxSupply: cfg.maxSupply,
      pegOrStartingPrice: cfg.pegOrStartingPrice,
      curveRate: cfg.curveRate,
      quantityPrecision: 8,
      displayPrecision: 8,
      totalFeeBps: cfg.totalFeeBps,
      revenueFeeBps: cfg.revenueFeeBps,
      stabilizationFeeBps: cfg.stabilizationFeeBps,
      createdAt: new Date(),
      updatedAt: new Date(),
      marketState: {
        id: `ms_${overrides.symbol}`,
        assetId: `asset_${overrides.symbol}`,
        treasuryInventory: d(overrides.treasury),
        circulatingSupply: d(overrides.circulating),
        protectedReserve: d(overrides.reserve),
        stabilizationFund: d("0"),
        accruedRevenue: d("0"),
        currentMarginalPrice: d(overrides.price ?? cfg.pegOrStartingPrice.toString()),
        version: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    };
  }

  it("reports healthy launch RMFC/NVA with no critical findings", () => {
    const npfc = fakeAsset({
      symbol: "RMFC",
      circulating: "0",
      treasury: "0",
      reserve: "0",
      price: "1",
    });
    const nva = fakeAsset({
      symbol: "NVA",
      circulating: "0",
      treasury: "1000000",
      reserve: "0",
      price: "5",
    });
    assert.equal(checkAssetMarketInvariants(npfc).filter((i) => i.severity === "CRITICAL").length, 0);
    assert.equal(checkAssetMarketInvariants(nva).filter((i) => i.severity === "CRITICAL").length, 0);
  });

  it("fingerprints reserve deficits stably for dedupe", () => {
    const deficit = fakeAsset({
      symbol: "RMFC",
      circulating: "100",
      treasury: "0",
      reserve: "50",
    });
    const issues = checkAssetMarketInvariants(deficit);
    const backing = issues.find((i) => i.checkKey === "npfc_backing");
    assert.ok(backing);
    assert.equal(backing!.severity, "CRITICAL");
    const fp = fingerprintIssue({ checkKey: "npfc_backing", assetId: deficit.id });
    assert.equal(backing!.fingerprint, fp);
    assert.equal(
      fingerprintIssue({ checkKey: "npfc_backing", assetId: deficit.id }),
      fp,
    );
  });

  it("flags fixed-supply conservation failures", () => {
    const broken = fakeAsset({
      symbol: "VLT",
      circulating: "10",
      treasury: "100",
      reserve: "0",
    });
    const issues = checkAssetMarketInvariants(broken);
    assert.ok(issues.some((i) => i.checkKey === "fixed_supply_conservation"));
  });
});

describe("crypto revenue sweep and contribution guards", () => {
  it("contribution path rejects negative amounts via CryptoOpsError", async () => {
    // Pure validation path — import helpers through ops errors used by services
    const { requireNonemptyReason } = await import("./crypto-ops-errors");
    assert.throws(() => requireNonemptyReason("  "), (e: unknown) => e instanceof CryptoOpsError);

    const src = read("src/lib/terminal/crypto/crypto-contribution.service.ts");
    assert.match(src, /NEGATIVE_AMOUNT/);
    assert.match(src, /!amount\.greaterThan\(0\)/);
    assert.match(src, /isRobinhoodAdmin/);

    const sweep = read("src/lib/terminal/crypto/crypto-revenue-sweep.service.ts");
    assert.match(sweep, /INSUFFICIENT_REVENUE/);
    assert.match(sweep, /DESTINATION_NOT_CONFIGURED/);
    assert.match(sweep, /ROBINHOOD_CRYPTO_REVENUE_PORTFOLIO_ID/);
    assert.match(sweep, /FOR UPDATE/);
    assert.doesNotMatch(sweep, /PROTECTED_RESERVE/);
  });
});

describe("crypto ops permission and UI Lab source contracts", () => {
  it("wires requireRobinhoodAdmin / requireRobinhoodAdmin and UI Lab gates", () => {
    const fns = read("src/lib/terminal/crypto/crypto-ops.functions.ts");
    assert.match(fns, /requireRobinhoodAdmin/);
    assert.match(fns, /requireRobinhoodAdmin/);
    assert.match(fns, /assertNotUiLabMutation\("Terminal crypto lifecycle"\)/);
    assert.match(fns, /assertNotUiLabMutation\("Terminal crypto revenue sweep"\)/);
    assert.match(fns, /assertNotUiLabMutation\("Terminal crypto contribution"\)/);
    assert.match(fns, /assertNotUiLabMutation\("Terminal crypto reconciliation"\)/);
    assert.match(fns, /requireRobinhoodOps/);
  });

  it("documents revenue portfolio env and includes crypto in the Redmont Market Access baseline", () => {
    const env = read(".env.example");
    assert.match(env, /ROBINHOOD_CRYPTO_REVENUE_PORTFOLIO_ID/);
    const sql = read(
      "prisma/robinhood/migrations/20261028030000_robinhood_initial_baseline/migration.sql",
    );
    assert.match(sql, /TerminalCryptoAssetStatusChange/);
    assert.match(sql, /TerminalCryptoReconciliationRun/);
    assert.match(sql, /TerminalCryptoReconciliationIssue/);
    assert.match(sql, /TerminalCryptoRevenueSweep/);
    assert.match(sql, /TerminalCryptoExternalContribution/);
    assert.match(sql, /EXTERNAL_PROTECTED_CONTRIBUTION/);
    assert.match(sql, /open_fingerprint/);
    assert.match(sql, /"status" "TerminalCryptoAssetStatus" NOT NULL DEFAULT 'DRAFT'/);
    assert.doesNotMatch(sql, /INSERT INTO "TerminalCryptoAsset"/);
  });

  it("registers reconciliation and candle rollup cron routes", () => {
    const reconciliation = read("src/routes/api/cron/terminal-crypto-reconciliation.ts");
    const candles = read("src/routes/api/cron/terminal-crypto-candle-rollup.ts");
    assert.match(reconciliation, /handleCronRoute/);
    assert.match(candles, /handleCronRoute/);
    assert.match(reconciliation, /runCryptoReconciliation/);
    assert.match(candles, /rollupCryptoCandles/);
  });
});

describe("candle rollup helpers", () => {
  it("floors timestamps to interval starts without inventing trades", () => {
    const at = new Date("2026-07-31T12:07:30.000Z");
    const m5 = floorToIntervalStart(at, 5);
    assert.equal(m5.toISOString(), "2026-07-31T12:05:00.000Z");
    const h1 = floorToIntervalStart(at, 60);
    assert.equal(h1.toISOString(), "2026-07-31T12:00:00.000Z");
  });
});

describe("financial idempotency scopes", () => {
  it("extends FinancialIdempotencyScope for Phase 4", () => {
    const src = read("src/server/financial-idempotency.service.ts");
    assert.match(src, /terminal_crypto_lifecycle/);
    assert.match(src, /terminal_crypto_revenue_sweep/);
    assert.match(src, /terminal_crypto_contribution/);
    assert.match(src, /terminal_crypto_reconciliation/);
  });
});

// Keep Prisma Decimal import used for type presence in schema-related asserts
void Prisma;
