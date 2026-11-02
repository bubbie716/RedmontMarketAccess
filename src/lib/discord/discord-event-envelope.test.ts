import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCustomerDmIdempotencyKey,
  buildStaffAuditIdempotencyKey,
  isDiscordTerminalDeliveryEnabled,
  resolveDiscordProductSource,
  resolveOutboxTargetBot,
  staffAuditProductToSource,
} from "./discord-event-envelope.ts";

describe("Redmont Market Access Discord event envelope", () => {
  it("classifies customer and operator events under the Redmont Market Access product", () => {
    assert.equal(resolveDiscordProductSource("TERMINAL_CRYPTO_ORDER_FILLED"), "terminal");
    assert.equal(resolveDiscordProductSource("OPS_JOB_FAILED"), "terminal");
  });

  it("routes every Redmont Market Access event to the single delivery worker", () => {
    assert.equal(
      resolveOutboxTargetBot({ product: "terminal", channelClass: "staff_ops", eventType: "OPS_JOB_FAILED" }),
      "terminal",
    );
  });

  it("enables Redmont Market Access Discord delivery by default", () => {
    assert.equal(isDiscordTerminalDeliveryEnabled(), true);
  });

  it("maps staff audit labels into the Redmont Market Access product scope", () => {
    assert.equal(staffAuditProductToSource("Redmont Market Access"), "terminal");
    assert.equal(staffAuditProductToSource("System"), "terminal");
    assert.equal(staffAuditProductToSource("unknown product"), "terminal");
  });

  it("builds stable idempotency keys", () => {
    assert.equal(
      buildCustomerDmIdempotencyKey({
        userId: "u1",
        type: "TERMINAL_CRYPTO_ORDER_FILLED",
        notificationId: "n1",
      }),
      "customer-dm:u1:TERMINAL_CRYPTO_ORDER_FILLED:n1",
    );
    assert.equal(
      buildStaffAuditIdempotencyKey("audit-log:FOO:bar", "fallback"),
      "staff-audit:audit-log:FOO:bar",
    );
    assert.equal(
      buildStaffAuditIdempotencyKey("staff-audit:already", "fallback"),
      "staff-audit:already",
    );
  });
});
