import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Prisma } from "@prisma/client";
import {
  formatCompactVolume,
  formatMarketCap,
  formatTerminalMoney,
  formatTerminalPercent,
  formatTerminalPrice,
} from "@/lib/terminal/format";
import { estimateOrderValue, validateOrderPreview } from "@/lib/terminal/order-validation";
import { filterOrders, filterSecurities, sortSecurities } from "@/lib/terminal/market-filters";
import { UnavailableTseClient, emptyLocalPortfolioSnapshot } from "@/lib/terminal/unavailable-tse-client";
import {
  createTseClient,
  getTseClient,
  resetTseClientForTests,
  resolveTerminalTseMode,
} from "@/lib/terminal/tse-client";
import {
  decimalToNumber,
  serializeMoney,
  serializeQuantity,
  toDecimal,
} from "@/lib/terminal/terminal-decimal";
import {
  TerminalPersistenceUnavailableError,
  listAccessibleTerminalPortfolios,
} from "@/lib/terminal/terminal-portfolio.service";
import type { RobinhoodUser } from "@/lib/auth/types";
import { SITE_KEYS } from "@/config/sites";
import {
  getFixtureSecurity,
  listFixtureSecurities,
} from "@/lib/terminal/ui-lab/ui-lab-terminal-market-fixtures";

function testUser(overrides: Partial<RobinhoodUser> = {}): RobinhoodUser {
  return {
    id: "terminal-user-one",
    discordId: "111",
    discordUsername: "trader",
    avatarUrl: null,
    email: "trader@test.local",
    minecraftUsername: "trader",
    tags: [],
    accountStatus: "active",
    internalAccess: false,
    createdAt: new Date("2025-01-01T00:00:00.000Z").toISOString(),
    lastLoginAt: new Date("2025-01-01T00:00:00.000Z").toISOString(),
    ...overrides,
  };
}

describe("terminal format", () => {
  it("formats money and signed variants", () => {
    assert.equal(formatTerminalMoney(1234.5), "$1,234.50");
    assert.equal(formatTerminalMoney(-12.3, { signed: true }), "-$12.30");
    assert.equal(formatTerminalMoney(12.3, { signed: true }), "+$12.30");
  });

  it("formats percent with sign", () => {
    assert.equal(formatTerminalPercent(2.5), "+2.50%");
    assert.equal(formatTerminalPercent(-1.25), "-1.25%");
  });

  it("formats price and volume", () => {
    assert.equal(formatTerminalPrice(18.72), "$18.72");
    assert.equal(formatCompactVolume(1_842_300), "1.84M");
    assert.equal(formatMarketCap(null), "—");
  });
});

describe("terminal decimal boundary", () => {
  it("serializes Decimal money and quantities safely", () => {
    const money = toDecimal("1234.567");
    assert.equal(serializeMoney(money), 1234.57);
    assert.equal(serializeQuantity(toDecimal("10.123456789")), 10.12345679);
    assert.equal(decimalToNumber(new Prisma.Decimal("0.00")), 0);
  });
});

describe("terminal market filters", () => {
  const rows = listFixtureSecurities();

  it("filters by query and gainers/losers", () => {
    const redmont = filterSecurities(rows, { query: "redmont" });
    assert.equal(redmont.length, 2);
    assert.deepEqual(
      redmont.map((security) => security.symbol).sort(),
      ["NPRT", "RDMH"],
    );
    assert.ok(filterSecurities(rows, { filter: "gainers" }).every((r) => r.dayChangePercent > 0));
    assert.ok(filterSecurities(rows, { filter: "losers" }).every((r) => r.dayChangePercent < 0));
  });

  it("sorts by day change", () => {
    const sorted = sortSecurities(rows, "dayChangePercent", "desc");
    assert.ok((sorted[0]?.dayChangePercent ?? 0) >= (sorted[1]?.dayChangePercent ?? 0));
  });

  it("filters orders", () => {
    const orders = [
      { status: "open" as const, side: "buy" as const },
      { status: "filled" as const, side: "sell" as const },
    ];
    assert.equal(filterOrders(orders, { status: "open" }).length, 1);
    assert.equal(filterOrders(orders, { side: "sell" }).length, 1);
  });
});

describe("terminal order validation", () => {
  const security = getFixtureSecurity("RDMH")!;
  const portfolioId = "tp_test_core";

  it("estimates order value", () => {
    const est = estimateOrderValue(10, security.lastPrice);
    assert.ok(est.estimatedValue > 0);
    assert.ok(est.estimatedFees >= 0);
  });

  it("validates a market buy", () => {
    const result = validateOrderPreview({
      order: {
        portfolioId,
        symbol: "RDMH",
        side: "buy",
        type: "market",
        quantity: 1,
      },
      security,
      buyingPower: 100_000,
      holding: null,
      marketStatus: "open",
    });
    assert.equal(result.ok, true);
  });
});

describe("TSE mode defaults and fail-closed live", () => {
  it("defaults to unavailable even in non-production when unset", () => {
    const prev = process.env.ROBINHOOD_MARKET_MODE;
    const prevVite = process.env.VITE_ROBINHOOD_MARKET_MODE;
    delete process.env.ROBINHOOD_MARKET_MODE;
    delete process.env.VITE_ROBINHOOD_MARKET_MODE;
    assert.equal(resolveTerminalTseMode(), "unavailable");
    if (prev === undefined) delete process.env.ROBINHOOD_MARKET_MODE;
    else process.env.ROBINHOOD_MARKET_MODE = prev;
    if (prevVite === undefined) delete process.env.VITE_ROBINHOOD_MARKET_MODE;
    else process.env.VITE_ROBINHOOD_MARKET_MODE = prevVite;
  });

  it("ignores mock mode for normal runtime", () => {
    const prev = process.env.ROBINHOOD_MARKET_MODE;
    process.env.ROBINHOOD_MARKET_MODE = "mock";
    assert.equal(resolveTerminalTseMode(), "unavailable");
    process.env.ROBINHOOD_MARKET_MODE = prev;
  });

  it("live without adapter still returns UnavailableTseClient", () => {
    const prev = process.env.ROBINHOOD_MARKET_MODE;
    process.env.ROBINHOOD_MARKET_MODE = "live";
    resetTseClientForTests();
    const client = createTseClient({ userId: "x" });
    assert.equal(client.mode, "unavailable");
    assert.ok(client instanceof UnavailableTseClient);
    process.env.ROBINHOOD_MARKET_MODE = prev;
    resetTseClientForTests();
  });

  it("factory uses unavailable for explicit unavailable mode", () => {
    const prev = process.env.ROBINHOOD_MARKET_MODE;
    process.env.ROBINHOOD_MARKET_MODE = "unavailable";
    assert.equal(createTseClient().mode, "unavailable");
    process.env.ROBINHOOD_MARKET_MODE = prev;
  });

  it("scoped clients do not share across users", () => {
    resetTseClientForTests();
    const a = getTseClient({ userId: "a" });
    const b = getTseClient({ userId: "b" });
    assert.notEqual(a, b);
    resetTseClientForTests();
  });
});

describe("unavailable TSE client", () => {
  it("disables trading and returns empty market data", async () => {
    const client = new UnavailableTseClient();
    assert.equal(client.mode, "unavailable");
    assert.deepEqual(await client.listSecurities(), []);
    assert.equal(await client.getSecurity(), null);
    const submit = await client.submitOrder({
      portfolioId: "p1",
      symbol: "RDMH",
      side: "buy",
      type: "market",
      quantity: 1,
    });
    assert.equal(submit.ok, false);
    if (!submit.ok) assert.equal(submit.code, "unavailable");
  });

  it("empty local portfolio snapshot uses cash as its total value", () => {
    const snap = emptyLocalPortfolioSnapshot("p1");
    assert.equal(snap.valuationAvailable, false);
    assert.equal(snap.totalValue, snap.cashBalance);
    assert.equal(snap.cashBalance, 0);
    assert.deepEqual(snap.holdings, []);
  });
});

describe("persistence without DB never falls back to memory fixtures", () => {
  it("listAccessibleTerminalPortfolios fails closed when ROBINHOOD_DATABASE_URL is unset", async () => {
    const prev = process.env.ROBINHOOD_DATABASE_URL;
    const prevStore = process.env.TERMINAL_PORTFOLIO_STORE;
    process.env.ROBINHOOD_DATABASE_URL = "";
    delete process.env.TERMINAL_PORTFOLIO_STORE;
    try {
      await listAccessibleTerminalPortfolios(testUser());
      assert.fail("expected TerminalPersistenceUnavailableError");
    } catch (error) {
      assert.ok(error instanceof TerminalPersistenceUnavailableError);
    } finally {
      if (prev === undefined) delete process.env.ROBINHOOD_DATABASE_URL;
      else process.env.ROBINHOOD_DATABASE_URL = prev;
      if (prevStore === undefined) delete process.env.TERMINAL_PORTFOLIO_STORE;
      else process.env.TERMINAL_PORTFOLIO_STORE = prevStore;
    }
  });

  it("portfolio service source has no memory fixture fallback", () => {
    const src = readFileSync(
      join(process.cwd(), "src/lib/terminal/terminal-portfolio.service.ts"),
      "utf8",
    );
    assert.doesNotMatch(src, /TERMINAL_PORTFOLIO_STORE|seedMemoryStore|memoryByUser/);
    assert.match(src, /TerminalPersistenceUnavailableError/);
  });
});

describe("UI Lab fixture isolation", () => {
  it("normal runtime modules do not statically import UI Lab fixtures", () => {
    const libRoot = join(process.cwd(), "src/lib/terminal");
    const forbidden = [
      "terminal-portfolio.service.ts",
      "terminal-local.service.ts",
      "tse-client.ts",
      "unavailable-tse-client.ts",
      "terminal-ops-admin.service.ts",
    ];
    for (const file of forbidden) {
      const src = readFileSync(join(libRoot, file), "utf8");
      assert.doesNotMatch(src, /ui-lab\//);
      assert.doesNotMatch(src, /ui-lab-terminal-market-fixtures/);
      assert.doesNotMatch(src, /ui-lab-terminal-fixture-ledger/);
      assert.doesNotMatch(src, /MockTseClient/);
    }
    const envSrc = readFileSync(join(libRoot, "terminal-ops-environment.ts"), "utf8");
    assert.doesNotMatch(envSrc, /ui-lab-terminal-market-fixtures/);
    assert.doesNotMatch(envSrc, /MockTseClient/);
    assert.match(envSrc, /UiLabDemonstrationTseClient|UI Lab/);
  });

  it("obsolete mock runtime paths are removed from terminal lib root", () => {
    const names = readdirSync(join(process.cwd(), "src/lib/terminal"));
    assert.ok(!names.includes("mock-tse-client.ts"));
    assert.ok(!names.includes("terminal-fixtures.ts"));
    assert.ok(!names.includes("terminal-fixture-ledger.ts"));
  });

  it("terminal.functions gates UI Lab behind isUiLabMode", () => {
    const src = readFileSync(
      join(process.cwd(), "src/lib/terminal/terminal.functions.ts"),
      "utf8",
    );
    assert.match(src, /isUiLabMode/);
    assert.match(src, /ui-lab\/ui-lab-demonstration-tse-client/);
  });
});

describe("public Terminal truthful copy", () => {
  it("home stays usable while market data is unavailable", () => {
    const home = readFileSync(join(process.cwd(), "src/routes/terminal/index.tsx"), "utf8");
    assert.match(home, /marketDataAvailable/);
    assert.doesNotMatch(home, /Valuation unavailable/);
    assert.doesNotMatch(home, /TerminalUnavailableState/);
    assert.match(home, /Create your first portfolio|Create portfolio/);
  });

  it("home portfolio cards surface market value, buying power, and day change", () => {
    const card = readFileSync(
      join(process.cwd(), "src/components/terminal/portfolio-switcher.tsx"),
      "utf8",
    );
    assert.match(card, /Market value/);
    assert.match(card, /Buying power/);
    assert.match(card, /PriceChange/);
    assert.doesNotMatch(card, /Cash value/);
    assert.doesNotMatch(card, /Markets offline/);
  });

  it("portfolio detail does not block on unavailable TSE mode", () => {
    const detail = readFileSync(
      join(process.cwd(), "src/routes/terminal/portfolio/$portfolioId.tsx"),
      "utf8",
    );
    assert.doesNotMatch(detail, /if \(data\.mode === "unavailable"\)/);
  });
});

describe("Redmont Market Access product scope", () => {
  it("exposes one standalone product site", () => {
    assert.deepEqual(SITE_KEYS, ["terminal"]);
  });
});
