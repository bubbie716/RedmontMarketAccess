import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { brandFooterForEvent } from "./discord-branding.ts";
import {
  UnknownDiscordEventError,
  isDiscordProductAwareRoutingEnabled,
  isRobinhoodCustomerNotification,
  listRegisteredDiscordEventTypes,
  resolveDiscordBrandForEvent,
  resolveDiscordEventDefinition,
  shouldStrictDiscordEventRegistry,
} from "./discord-event-registry.ts";
import { resolveStaffDiscordChannel } from "./discord-channel-routing.ts";
import { buildNotificationDmPayload } from "./notification-dm.ts";

describe("Redmont Market Access Discord event registry", () => {
  const keys = [
    "DISCORD_STRICT_EVENT_REGISTRY",
    "ROBINHOOD_DISCORD_STAFF_AUDIT_CHANNEL_ID",
  ] as const;
  const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

  afterEach(() => {
    for (const key of keys) {
      const value = original[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("keeps Redmont Market Access customer events on its own worker", () => {
    const filled = resolveDiscordEventDefinition("TERMINAL_CRYPTO_ORDER_FILLED");
    assert.equal(filled.product, "terminal");
    assert.equal(filled.deliveryBot, "terminal");
    assert.equal(filled.channelClass, "customer_dm");
    assert.equal(isRobinhoodCustomerNotification("TERMINAL_CRYPTO_ORDER_FILLED"), true);
    assert.equal(isRobinhoodCustomerNotification("TRANSFER_COMPLETED"), false);
    assert.equal(isRobinhoodCustomerNotification("BANK_ACCOUNT_OPENED"), false);
  });

  it("rejects event types belonging to products not present in this app", () => {
    assert.throws(() => resolveDiscordEventDefinition("BANK_ACCOUNT_OPENED"), UnknownDiscordEventError);
    assert.throws(() => resolveDiscordEventDefinition("COMPANY_VERIFIED"), UnknownDiscordEventError);
    assert.equal(resolveDiscordEventDefinition("TERMINAL_CRYPTO_FEE_CONFIG_UPDATED").deliveryBot, "terminal");
  });

  it("keeps Redmont Market Access brand and links on all event fallbacks", () => {
    for (const type of [
      "TERMINAL_CRYPTO_ORDER_FILLED",
      "TERMINAL_FUNDING_COMPLETED",
      "TRANSFER_COMPLETED",
      "UNKNOWN_EVENT_FOR_BRANDING",
    ]) {
      assert.equal(resolveDiscordBrandForEvent(type).footer, "Redmont Market Access · Redmont");
      assert.equal(brandFooterForEvent(type), "Redmont Market Access · Redmont");
    }

    const payload = buildNotificationDmPayload({
      title: "Crypto purchase filled",
      body: "Bought 1 NVA",
      linkUrl: "/terminal/orders",
      eventType: "TERMINAL_CRYPTO_ORDER_FILLED",
    });
    assert.equal((payload.embed.footer as { text: string }).text, "Redmont Market Access · Redmont");
    const button = (payload.components[0] as { components: Array<{ label: string }> }).components[0];
    assert.equal(button.label, "View on Redmont Market Access");
    assert.equal(
      (payload.embed as { url?: string }).url,
      "http://localhost:3000/terminal/orders",
    );
  });

  it("throws on unknown events in strict/test mode", () => {
    process.env.DISCORD_STRICT_EVENT_REGISTRY = "1";
    assert.equal(shouldStrictDiscordEventRegistry(), true);
    assert.throws(
      () => resolveDiscordEventDefinition("TOTALLY_UNKNOWN_EVENT_XYZ"),
      UnknownDiscordEventError,
    );
  });

  it("uses product-aware routing by default", () => {
    assert.equal(isDiscordProductAwareRoutingEnabled(), true);
  });

  it("requires an explicitly configured Redmont Market Access staff channel", () => {
    delete process.env.ROBINHOOD_DISCORD_STAFF_AUDIT_CHANNEL_ID;
    const route = resolveStaffDiscordChannel({ product: "terminal", channelClass: "staff_ops" });
    assert.equal(route.ok, false);
    if (!route.ok) assert.equal(route.reason, "robinhood_staff_channel_not_configured");
  });

  it("registers only Redmont Market Access and operator events", () => {
    const events = listRegisteredDiscordEventTypes();
    assert.ok(events.length >= 20);
    assert.equal(events.some((event) => /^(BANK|ALTA_|COMPANY_|LOAN_)/.test(event)), false);
  });
});
