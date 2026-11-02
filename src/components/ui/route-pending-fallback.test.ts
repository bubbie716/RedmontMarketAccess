import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveRouteSkeleton } from "@/components/ui/route-pending-fallback";

function skeletonName(pathname: string): string {
  const node = resolveRouteSkeleton(pathname);
  if (!node || typeof node !== "object" || !("type" in node)) return "unknown";
  const type = node.type;
  if (typeof type === "function") return type.name || "Anonymous";
  return "unknown";
}

describe("resolveRouteSkeleton", () => {
  it("maps Redmont Market Access operations, markets, and root routes", () => {
    assert.equal(skeletonName("/internal"), "SkeletonInternalDashboard");
    assert.equal(skeletonName("/internal/terminal/crypto"), "SkeletonInternalTablePage");
    assert.equal(skeletonName("/internal/terminal/orders"), "SkeletonInternalTablePage");
    assert.equal(skeletonName("/terminal"), "SkeletonMarketsDashboard");
    assert.equal(skeletonName("/terminal/markets"), "SkeletonMarketsDashboard");
    assert.equal(skeletonName("/"), "SkeletonMarketsDashboard");
  });

  it("uses the generic fallback for routes outside this standalone app", () => {
    assert.equal(skeletonName("/bank"), "SkeletonGenericPage");
    assert.equal(skeletonName("/companies"), "SkeletonGenericPage");
    assert.equal(skeletonName("/admin"), "SkeletonGenericPage");
  });
});
