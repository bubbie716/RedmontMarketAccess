import assert from "node:assert/strict";
import { describe, it, beforeEach, afterEach } from "node:test";
import {
  buildStaffAuditViewLink,
  formatStaffAuditAction,
  formatStaffAuditMessage,
} from "./staff-audit-format.ts";
import { maskAccountNumber, sanitizeStaffAuditDetails } from "./staff-audit-privacy.ts";
import {
  resetStaffAuditDedupeCacheForTests,
  sendStaffAuditMessageAsync,
} from "@/server/staff-audit-notification.service.ts";

describe("staff audit formatting", () => {
  const originalBaseUrl = process.env.ROBINHOOD_WEB_BASE_URL;
  const originalChannelId = process.env.DISCORD_TERMINAL_STAFF_AUDIT_CHANNEL_ID;
  const originalBotToken = process.env.DISCORD_TERMINAL_BOT_TOKEN;
  const originalGuildId = process.env.DISCORD_TERMINAL_GUILD_ID;

  beforeEach(() => {
    process.env.ROBINHOOD_WEB_BASE_URL = "https://robinhood.example";
    delete process.env.DISCORD_TERMINAL_STAFF_AUDIT_CHANNEL_ID;
    delete process.env.DISCORD_TERMINAL_BOT_TOKEN;
    delete process.env.DISCORD_TERMINAL_GUILD_ID;
    resetStaffAuditDedupeCacheForTests();
  });

  afterEach(() => {
    if (originalBaseUrl === undefined) delete process.env.ROBINHOOD_WEB_BASE_URL;
    else process.env.ROBINHOOD_WEB_BASE_URL = originalBaseUrl;
    if (originalChannelId === undefined) delete process.env.DISCORD_TERMINAL_STAFF_AUDIT_CHANNEL_ID;
    else process.env.DISCORD_TERMINAL_STAFF_AUDIT_CHANNEL_ID = originalChannelId;
    if (originalBotToken === undefined) delete process.env.DISCORD_TERMINAL_BOT_TOKEN;
    else process.env.DISCORD_TERMINAL_BOT_TOKEN = originalBotToken;
    if (originalGuildId === undefined) delete process.env.DISCORD_TERMINAL_GUILD_ID;
    else process.env.DISCORD_TERMINAL_GUILD_ID = originalGuildId;
    resetStaffAuditDedupeCacheForTests();
  });

  it("formats plain text with severity, product, actor, details, and view link", () => {
    const message = formatStaffAuditMessage({
      product: "Redmont Market Access",
      action: "Deposit request submitted",
      actorLabel: "Carter Townshend",
      details: "$25,000.00 · Ref DEP-123",
      internalUrl: "/internal/terminal/transactions/txn-123",
      severity: "ACTION",
    });

    assert.match(message, /^\[ACTION\] \[Redmont Market Access\] Deposit request submitted — Carter Townshend/);
    assert.match(message, /View: https:\/\/robinhood\.example\/internal\/terminal\/transactions\/txn-123$/);
  });

  it("labels Discord bot source on the action", () => {
    const action = formatStaffAuditAction("Deposit request submitted", "discord_bot");
    assert.equal(action, "Deposit request submitted via Discord");
  });

  it("builds internal links from ROBINHOOD_WEB_BASE_URL", () => {
    assert.equal(
      buildStaffAuditViewLink("/internal/settings"),
      "https://robinhood.example/internal/settings",
    );
  });

  it("masks account numbers in details", () => {
    const sanitized = sanitizeStaffAuditDetails("From AB-1234-567890 to merchant");
    assert.equal(sanitized, "From AB-1234-**90 to merchant");
  });

  it("skips Discord delivery safely in test mode (no network)", async () => {
    const result = await sendStaffAuditMessageAsync({
      product: "Redmont Market Access",
      action: "Transfer completed",
      actorName: "Carter Townshend",
      details: "$100.00",
      internalUrl: "/internal/terminal/transfers",
      severity: "INFO",
    });

    assert.equal(result.sent, false);
    // Central delivery guard short-circuits before channel/credential checks in tests.
    assert.equal(result.reason, "disabled");
  });

  it("keeps repeated messages blocked when Discord delivery is disabled", async () => {
    const input = {
      product: "Redmont Market Access" as const,
      action: "Payment sent",
      actorName: "Carter Townshend",
      dedupeKey: "robinhood-payment-sent:REF-1",
      severity: "INFO" as const,
    };

    const first = await sendStaffAuditMessageAsync(input);
    const second = await sendStaffAuditMessageAsync(input);

    assert.equal(first.sent, false);
    assert.equal(second.sent, false);
    assert.equal(first.reason, "disabled");
    assert.equal(second.reason, "disabled");
  });
});
