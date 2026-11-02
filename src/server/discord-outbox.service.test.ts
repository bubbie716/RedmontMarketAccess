import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  deliverDiscordOutboxPayload,
  enqueueDiscordOutboxEvent,
  isDiscordOutboxDualWriteEnabled,
  assertValidTargetBot,
  processDiscordOutboxForBot,
} from "./discord-outbox.service.ts";

describe("discord outbox dual-write flag", () => {
  const original = process.env.ROBINHOOD_DISCORD_OUTBOX_DUAL_WRITE;
  const legacy = process.env.DISCORD_OUTBOX_DUAL_WRITE;

  afterEach(() => {
    if (original === undefined) delete process.env.ROBINHOOD_DISCORD_OUTBOX_DUAL_WRITE;
    else process.env.ROBINHOOD_DISCORD_OUTBOX_DUAL_WRITE = original;
    if (legacy === undefined) delete process.env.DISCORD_OUTBOX_DUAL_WRITE;
    else process.env.DISCORD_OUTBOX_DUAL_WRITE = legacy;
  });

  it("is disabled unless explicitly enabled", () => {
    delete process.env.ROBINHOOD_DISCORD_OUTBOX_DUAL_WRITE;
    process.env.DISCORD_OUTBOX_DUAL_WRITE = "true";
    assert.equal(isDiscordOutboxDualWriteEnabled(), false);
    process.env.ROBINHOOD_DISCORD_OUTBOX_DUAL_WRITE = "false";
    assert.equal(isDiscordOutboxDualWriteEnabled(), false);
  });

  it("enables for true / 1 / yes", () => {
    process.env.ROBINHOOD_DISCORD_OUTBOX_DUAL_WRITE = "true";
    assert.equal(isDiscordOutboxDualWriteEnabled(), true);
    process.env.ROBINHOOD_DISCORD_OUTBOX_DUAL_WRITE = "1";
    assert.equal(isDiscordOutboxDualWriteEnabled(), true);
    process.env.ROBINHOOD_DISCORD_OUTBOX_DUAL_WRITE = "yes";
    assert.equal(isDiscordOutboxDualWriteEnabled(), true);
  });

  it("enqueue is a no-op when dual-write is off (no DB write)", async () => {
    delete process.env.ROBINHOOD_DISCORD_OUTBOX_DUAL_WRITE;
    const id = await enqueueDiscordOutboxEvent({
      envelope: {
        idempotencyKey: "test-noop-key",
        product: "terminal",
        eventType: "TERMINAL_CRYPTO_ORDER_FILLED",
        targetBot: "terminal",
        channelClass: "customer_dm",
        displayPayload: {
          kind: "customer_dm",
          userId: "u1",
          title: "Transfer",
          body: "Done",
        },
      },
    });
    assert.equal(id, null);
  });
});

describe("Redmont Market Access outbox payload delivery helper (mocked REST)", () => {
  it("delivers a validated customer payload via injected transport", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const result = await deliverDiscordOutboxPayload(
      {
        kind: "customer_dm",
        userId: "user-1",
        title: "Crypto fill",
        body: "Order filled",
        linkUrl: "/terminal",
        linkLabel: "View",
        notificationId: "notif-1",
      },
      {
        dispatchCustomerDm: async (input) => {
          calls.push(input);
          return { sent: true };
        },
        dispatchStaffAudit: async () => {
          throw new Error("should not call staff audit");
        },
      },
    );

    assert.equal(result.sent, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.userId, "user-1");
    assert.equal(calls[0]?.title, "Crypto fill");
  });

  it("delivers staff_audit via injected Redmont Market Access dispatch (no live Discord)", async () => {
    const contents: string[] = [];
    const result = await deliverDiscordOutboxPayload(
      {
        kind: "staff_audit",
        content: "[INFO] [Redmont Market Access] Crypto order filled — System",
        product: "Redmont Market Access",
        action: "Crypto order filled",
      },
      {
        dispatchCustomerDm: async () => {
          throw new Error("should not call customer dm");
        },
        dispatchStaffAudit: async (content) => {
          contents.push(content);
          return { sent: true };
        },
      },
    );

    assert.equal(result.sent, true);
    assert.equal(contents.length, 1);
    assert.match(contents[0]!, /Redmont Market Access/);
  });

  it("propagates delivery failure reasons without throwing", async () => {
    const result = await deliverDiscordOutboxPayload(
      {
        kind: "customer_dm",
        userId: "user-2",
        title: "Fail",
        body: "Nope",
      },
      {
        dispatchCustomerDm: async () => ({ sent: false, reason: "not_configured" }),
        dispatchStaffAudit: async () => ({ sent: false }),
      },
    );
    assert.equal(result.sent, false);
    assert.equal(result.reason, "not_configured");
  });
});

describe("discord outbox env isolation", () => {
  beforeEach(() => {
    // Ensure unit suite never enables dual-write accidentally against a real DB.
    delete process.env.ROBINHOOD_DISCORD_OUTBOX_DUAL_WRITE;
  });

  it("keeps dual-write off by default in this suite", () => {
    assert.equal(isDiscordOutboxDualWriteEnabled(), false);
  });
});

describe("Redmont Market Access outbox worker isolation", () => {
  it("only accepts the Redmont Market Access worker name", () => {
    assert.equal(assertValidTargetBot("terminal"), "terminal");
    assert.throws(() => assertValidTargetBot("bank"), /invalid_target_bot/);
    assert.throws(() => assertValidTargetBot("secretary"), /invalid_target_bot/);
  });

  it("does not claim Redmont Market Access rows during test runtime", async () => {
    let queried = false;
    const store = {
      findDueIds: async () => {
        queried = true;
        return [];
      },
      claim: async () => null,
      markDeadInvalid: async () => {},
      finalize: async () => "sent" as const,
    };
    const result = await processDiscordOutboxForBot("terminal", new Date(), undefined, store);
    assert.equal(result.processed, 0);
    assert.equal(queried, false);
  });
});
