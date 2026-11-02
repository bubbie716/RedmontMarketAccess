import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import {
  isRefreshFailureSoft,
  matchPathname,
  mutationRefreshCopy,
  refreshMutationRouteData,
  scopePrefixes,
  shouldClearCachedMatch,
  type PostMutationRefreshResult,
} from "@/lib/router/post-mutation-refresh";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

function mockRouter(opts?: { invalidateImpl?: () => Promise<void> }) {
  const calls = {
    invalidate: 0,
    clearCache: 0,
    lastClearFilter: null as null | ((match: { pathname?: string; routeId?: string }) => boolean),
  };
  const router = {
    clearCache(args: { filter?: (match: { pathname?: string; routeId?: string }) => boolean }) {
      calls.clearCache += 1;
      calls.lastClearFilter = args.filter ?? null;
    },
    async invalidate(args?: { filter?: (match: { routeId?: string }) => boolean }) {
      calls.invalidate += 1;
      if (args?.filter) {
        assert.equal(args.filter({ routeId: "__root__" }), false);
        assert.equal(args.filter({ routeId: "/terminal/" }), true);
      }
      if (opts?.invalidateImpl) await opts.invalidateImpl();
    },
  };
  return { router, calls };
}

describe("Redmont Market Access post-mutation refresh scopes", () => {
  it("contains only Redmont Market Access, operator, and onboarding routes", () => {
    assert.deepEqual(scopePrefixes("terminal"), ["/terminal", "/internal/terminal"]);
    assert.deepEqual(scopePrefixes("internal"), ["/internal", "/terminal", "/onboarding"]);
    assert.ok(scopePrefixes("all").includes("/onboarding"));
    assert.ok(scopePrefixes("all").includes("/terminal"));
    assert.ok(!scopePrefixes("all").some((prefix) => /bank|companies|alta/i.test(prefix)));
  });

  it("never clears root data and respects path prefix boundaries", () => {
    const prefixes = scopePrefixes("all");
    assert.equal(shouldClearCachedMatch({ routeId: "__root__", pathname: "/" }, prefixes), false);
    assert.equal(shouldClearCachedMatch({ routeId: "/terminal/", pathname: "/terminal" }, prefixes), true);
    assert.equal(matchPathname("/terminal/orders", ["/terminal"]), true);
    assert.equal(matchPathname("/terminals", ["/terminal"]), false);
    assert.equal(matchPathname(undefined, ["/terminal"]), false);
  });

  it("deduplicates concurrent refreshes for the same scope", async () => {
    const { router, calls } = mockRouter();
    const [first, second] = await Promise.all([
      refreshMutationRouteData(router as never, "terminal"),
      refreshMutationRouteData(router as never, "terminal"),
    ]);
    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    assert.equal(calls.invalidate, 1);
    assert.equal(calls.clearCache, 1);
  });

  it("soft-fails without throwing when invalidate rejects", async () => {
    const { router } = mockRouter({ invalidateImpl: async () => { throw new Error("network"); } });
    const result = await refreshMutationRouteData(router as never, "terminal");
    assert.equal(result.ok, false);
    assert.equal(result.status, "failed");
    assert.equal(isRefreshFailureSoft(result), true);
  });

  it("refreshes customer and operator Redmont Market Access mutations without hard reloads", () => {
    const paths = [
      "routes/terminal/security/$symbol.tsx",
      "routes/terminal/orders.tsx",
      "routes/terminal/orders/scheduled.$instructionId.tsx",
      "routes/terminal/portfolio/$portfolioId.tsx",
      "routes/terminal/watchlist.tsx",
      "components/internal/workspace/terminal-order-workspace-view.tsx",
      "components/internal/workspace/terminal-crypto-asset-workspace-view.tsx",
    ];
    for (const path of paths) {
      const source = read(path);
      assert.match(source, /refreshMutationRouteData\(router, "terminal"\)/, path);
      assert.doesNotMatch(source, /window\.location\.reload\(|location\.reload\(/, path);
    }
  });

  it("keeps refresh implementation and product surface Redmont Market Access-only", () => {
    const refresh = read("lib/router/post-mutation-refresh.ts");
    const routeTree = read("routeTree.gen.ts");
    assert.doesNotMatch(refresh, /\/bank|\/companies|alta-card/i);
    assert.doesNotMatch(routeTree, /"\/bank|"\/companies|"\/internal\/bank/);
    assert.match(refresh, /clearCache/);
    assert.match(refresh, /invalidateRouteData/);
  });

  it("uses Updating / soft-fail completed copy", () => {
    assert.equal(mutationRefreshCopy("refreshing").visible, "Updating…");
    assert.equal(mutationRefreshCopy("updated").visible, "Updated.");
    assert.match(mutationRefreshCopy("failed").visible ?? "", /action completed.*may take a moment/i);
    assert.doesNotMatch(mutationRefreshCopy("failed").live, /failed|error/i);
  });

  it("treats failed refresh as separate from mutation success", () => {
    const failed: PostMutationRefreshResult = { ok: false, status: "failed" };
    const ok: PostMutationRefreshResult = { ok: true, status: "updated" };
    assert.equal(isRefreshFailureSoft(failed), true);
    assert.equal(isRefreshFailureSoft(ok), false);
  });
});
