import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  normalizeInternalSearch,
  serializeInternalSearch,
} from "@/lib/internal/normalize-internal-search";
import { withInternalSiteSearch } from "@/lib/internal/internal-route-search";
import { toRecordWorkspaceSearchParams } from "@/lib/internal/record-workspace-search";

describe("normalizeInternalSearch", () => {
  it("produces identical ordering regardless of input insertion order", () => {
    const a = normalizeInternalSearch({ tab: "overview", site: "terminal" });
    const b = normalizeInternalSearch({ site: "terminal", tab: "overview" });
    assert.deepEqual(Object.keys(a), Object.keys(b));
    assert.deepEqual(a, b);
    assert.equal(serializeInternalSearch(a), "site=terminal&tab=overview");
    assert.equal(serializeInternalSearch(b), "site=terminal&tab=overview");
  });

  it("keeps unknown valid keys in stable alphabetical order after priority keys", () => {
    const normalized = normalizeInternalSearch({
      zebra: "1",
      site: "terminal",
      alpha: "2",
      tab: "overview",
    });
    assert.deepEqual(Object.keys(normalized), ["site", "tab", "alpha", "zebra"]);
    assert.equal(serializeInternalSearch(normalized), "site=terminal&tab=overview&alpha=2&zebra=1");
  });

  it("omits undefined, null, and empty string values", () => {
    const normalized = normalizeInternalSearch({
      site: "terminal",
      tab: "overview",
      from: undefined,
      section: null,
      filter: "",
    });
    assert.deepEqual(normalized, { site: "terminal", tab: "overview" });
  });

  it("does not duplicate site", () => {
    const normalized = normalizeInternalSearch({ site: "terminal", tab: "overview" });
    assert.equal(Object.keys(normalized).filter((k) => k === "site").length, 1);
    assert.equal(serializeInternalSearch(normalized).split("site=").length - 1, 1);
  });
});

describe("withInternalSiteSearch canonical order", () => {
  it("always emits site before tab", () => {
    assert.equal(
      serializeInternalSearch(withInternalSiteSearch({ tab: "overview" }, "terminal")),
      "site=terminal&tab=overview",
    );
    assert.equal(
      serializeInternalSearch(withInternalSiteSearch({ site: "terminal", tab: "overview" }, "terminal")),
      "site=terminal&tab=overview",
    );
  });
});

describe("toRecordWorkspaceSearchParams canonical order", () => {
  it("places site before tab for workspace links", () => {
    assert.equal(
      serializeInternalSearch(
        toRecordWorkspaceSearchParams({ tab: "overview", site: "terminal" }),
      ),
      "site=terminal&tab=overview",
    );
    assert.equal(
      serializeInternalSearch(
        toRecordWorkspaceSearchParams({ site: "terminal", tab: "overview", from: "/internal/terminal/inbox?site=terminal" }),
      ),
      "site=terminal&tab=overview&from=%2Finternal%2Fterminal%2Finbox%3Fsite%3Dterminal",
    );
  });
});

describe("related-record link canonical order", () => {
  it("preserves Redmont Market Access record return state with canonical search ordering", () => {
    const search = toRecordWorkspaceSearchParams({
      tab: "activity",
      filter: "orders",
      site: "terminal",
      from: "/internal/terminal/inbox?site=terminal",
    });
    assert.deepEqual(Object.keys(search), ["site", "tab", "filter", "from"]);
    assert.equal(
      serializeInternalSearch(search),
      "site=terminal&tab=activity&filter=orders&from=%2Finternal%2Fterminal%2Finbox%3Fsite%3Dterminal",
    );
  });
});
