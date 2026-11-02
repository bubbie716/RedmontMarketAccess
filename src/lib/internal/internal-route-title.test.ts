import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveInternalRouteTitle } from "@/lib/internal/internal-route-title";

describe("resolveInternalRouteTitle", () => {
  it("returns deterministic titles for required cold-load routes", () => {
    assert.equal(resolveInternalRouteTitle("/internal"), "Home");
    assert.equal(resolveInternalRouteTitle("/internal/terminal"), "Home");
    assert.equal(resolveInternalRouteTitle("/internal/terminal/inbox"), "Redmont Market Access Inbox");
    assert.equal(resolveInternalRouteTitle("/internal/terminal/investors"), "Investors");
    assert.equal(
      resolveInternalRouteTitle("/internal/terminal/portfolios/tp_ui-lab-user_core"),
      "Portfolio",
    );
    assert.equal(resolveInternalRouteTitle("/internal/terminal/orders/order-1"), "Order");
    assert.equal(resolveInternalRouteTitle("/internal/terminal/crypto/NVA"), "Crypto market");
  });

  it("does not inherit titles across independent pathnames", () => {
    const order = resolveInternalRouteTitle("/internal/terminal/orders/order-1");
    const portfolio = resolveInternalRouteTitle("/internal/terminal/portfolios/portfolio-1");
    const crypto = resolveInternalRouteTitle("/internal/terminal/crypto/NVA");
    assert.equal(order, "Order");
    assert.equal(portfolio, "Portfolio");
    assert.equal(crypto, "Crypto market");
    assert.notEqual(order, portfolio);
    assert.notEqual(crypto, portfolio);
  });

  it("never returns empty or the generic Internal placeholder", () => {
    const paths = [
      "/internal",
      "/internal/terminal/inbox",
      "/internal/terminal/investors",
      "/internal/terminal/crypto/NVA",
      "/internal/terminal/portfolios/portfolio-1",
      "/internal/terminal/orders/o1",
      "/internal/terminal/system",
    ];
    for (const path of paths) {
      const title = resolveInternalRouteTitle(path);
      assert.ok(title.trim().length > 0, path);
      assert.notEqual(title, "Internal");
      assert.notEqual(title, "\u00a0");
    }
  });

  it("is pure — identical for the same pathname across calls", () => {
    const path = "/internal/terminal/crypto/NVA";
    assert.equal(resolveInternalRouteTitle(path), resolveInternalRouteTitle(path));
  });
});
