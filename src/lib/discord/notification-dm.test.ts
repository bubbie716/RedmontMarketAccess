import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  DEFAULT_ROBINHOOD_WEB_BASE_URL,
  resolvePublicLinkUrl,
  resolveRobinhoodWebBaseUrl,
} from "./notification-dm.ts";

describe("Redmont Market Access notification links", () => {
  const originalBaseUrl = process.env.ROBINHOOD_WEB_BASE_URL;
  const originalVercelUrl = process.env.VERCEL_URL;

  afterEach(() => {
    if (originalBaseUrl === undefined) delete process.env.ROBINHOOD_WEB_BASE_URL;
    else process.env.ROBINHOOD_WEB_BASE_URL = originalBaseUrl;
    if (originalVercelUrl === undefined) delete process.env.VERCEL_URL;
    else process.env.VERCEL_URL = originalVercelUrl;
  });

  it("defaults local notification links to the local Redmont Market Access app", () => {
    delete process.env.ROBINHOOD_WEB_BASE_URL;
    delete process.env.VERCEL_URL;
    assert.equal(resolveRobinhoodWebBaseUrl(), DEFAULT_ROBINHOOD_WEB_BASE_URL);
    assert.equal(resolvePublicLinkUrl("/terminal/orders"), "http://localhost:3000/terminal/orders");
  });

  it("uses only the Redmont Market Access base URL override", () => {
    process.env.ROBINHOOD_WEB_BASE_URL = "https://robinhood.example/";
    assert.equal(resolvePublicLinkUrl("/terminal/orders"), "https://robinhood.example/terminal/orders");
  });

  it("passes absolute URLs through unchanged", () => {
    assert.equal(
      resolvePublicLinkUrl("https://discord.com/channels/1/2"),
      "https://discord.com/channels/1/2",
    );
  });
});
