import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatRobinhoodUserDisplayName,
  formatRobinhoodUserHandle,
  formatRobinhoodUserInitials,
  formatDiscordUsername,
} from "@/lib/auth/user-display";

describe("user display identity", () => {
  it("prefers Minecraft username for display and handle", () => {
    const user = { minecraftUsername: "Steve", discordUsername: "steve.discord" };
    assert.equal(formatRobinhoodUserDisplayName(user), "Steve");
    assert.equal(formatRobinhoodUserHandle(user), "Steve");
    assert.equal(formatDiscordUsername(user), "steve.discord");
  });

  it("falls back to Discord when Minecraft is missing", () => {
    const user = { minecraftUsername: null, discordUsername: "carter.townshend" };
    assert.equal(formatRobinhoodUserDisplayName(user), "Carter Townshend");
    assert.equal(formatRobinhoodUserHandle(user), "carter.townshend");
  });

  it("builds initials from the preferred display name", () => {
    assert.equal(formatRobinhoodUserInitials({ minecraftUsername: "Steve", discordUsername: "x" }), "ST");
    assert.equal(
      formatRobinhoodUserInitials({ minecraftUsername: null, discordUsername: "ada.lovelace" }),
      "AL",
    );
  });
});
