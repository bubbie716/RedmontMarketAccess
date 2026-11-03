import type { WriteAuditLogInput } from "@/lib/internal/audit.types";
import { isUiLabMode } from "@/lib/auth/ui-lab";
import { isDiscordLiveDeliveryDisabled } from "@/lib/discord/discord-delivery-guard";
import type { StaffAuditSeverity, StaffAuditSource } from "@/lib/staff-audit/staff-audit-types";
import { sendStaffAuditMessage } from "@/server/staff-audit-notification.service";
import { dispatchStaffAuditDiscordMessage } from "@/server/staff-audit-discord-dispatch.service";

async function recordCommandAuditDeliveryFailure(
  input: WriteAuditLogInput,
  commandName: string,
  reason: string,
): Promise<void> {
  try {
    const { recordStaffAuditMessageFailure } = await import(
      "@/server/notification-delivery-audit.service"
    );
    await recordStaffAuditMessageFailure({
      product: "Redmont Market Access",
      action: `/${commandName}`,
      reason,
      entityId: input.entityId,
      metadata: {
        commandName,
        discordId: input.actorDiscordId ?? null,
      },
    });
  } catch (error) {
    console.error("[audit] failed to record command delivery failure", {
      commandName,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

function isAuditDiscordDisabled(): boolean {
  return isDiscordLiveDeliveryDisabled() || isUiLabMode() || process.env.VITE_UI_LAB_MODE === "true";
}

function labelForAction(action: string): string {
  const normalized = action.trim().replace(/[_\s]+/g, " ").toLowerCase();
  return normalized.replace(/\b\w/g, (letter) => letter.toUpperCase()) || "System event";
}

function severityFor(input: WriteAuditLogInput): StaffAuditSeverity {
  const severity = input.metadata?.severity;
  if (severity === "critical") return "CRITICAL";
  if (severity === "warning") return "WARNING";
  if (severity === "action") return "ACTION";
  return "INFO";
}

function sourceFor(input: WriteAuditLogInput): StaffAuditSource {
  const source = input.metadata?.source;
  if (source === "DISCORD_BOT" || source === "discord_bot") return "discord_bot";
  if (source === "CRON" || source === "cron") return "cron";
  if (source === "SYSTEM" || source === "system") return "system";
  return "website";
}

function safeDetails(input: WriteAuditLogInput): string {
  const reason = input.metadata?.reason;
  const parts = [input.description.trim()];
  if (typeof reason === "string" && reason.trim()) parts.push(`Reason: ${reason.trim()}`);
  return parts.filter(Boolean).join(" · ").slice(0, 900) || labelForAction(input.action);
}

function safeCommandText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  return value
    .trim()
    .replace(/[\r\n\t]+/g, " ")
    .split("")
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join("")
    .replace(/@/g, "@\u200b")
    .replace(/([\\`*_~|>])/g, "\\$1")
    .slice(0, maxLength);
}

/** Mirror Redmont Market Access audit rows to its own staff channel. Never routes through another product. */
export function notifyDiscordFromAuditLog(input: WriteAuditLogInput): void {
  if (isAuditDiscordDisabled()) return;

  if (sourceFor(input) === "discord_bot") {
    const commandSucceeded = input.action === "DISCORD_BOT_COMMAND_SUCCEEDED";
    const commandAttempted =
      input.action === "DISCORD_BOT_COMMAND_FAILED" ||
      input.action === "DISCORD_BOT_COMMAND_DENIED";
    if (commandSucceeded || commandAttempted) {
      const discordId = input.actorDiscordId?.trim();
      if (!discordId) return;

      const actorName = safeCommandText(input.metadata?.actorDisplayName, 80) ?? "Discord user";
      const rawCommand = input.metadata?.commandName;
      const commandName =
        typeof rawCommand === "string"
          ? rawCommand.trim().replace(/[^A-Za-z0-9 _-]/g, "").slice(0, 60)
          : "command";

      const commandDetail = safeCommandText(input.metadata?.commandDetail, 200);
      const reason = safeCommandText(input.metadata?.reason, 180);
      const failureReason = safeCommandText(input.metadata?.failureReason, 160)?.replace(/_/g, " ");
      const message = [
        commandSucceeded
          ? `Command succeeded by ${actorName} (Discord ID ${discordId}): /${commandName || "command"}`
          : `Command attempted by ${actorName} (Discord ID ${discordId}): /${commandName || "command"}`,
        commandDetail,
        failureReason ? `Issue: ${failureReason}` : undefined,
        reason ? `Reason: ${reason}` : undefined,
      ]
        .filter(Boolean)
        .join(" · ");
      void dispatchStaffAuditDiscordMessage(message, {
        product: "terminal",
        channelClass: "staff_ops",
      })
        .then(async (result) => {
          if (
            !result.sent &&
            result.reason !== "disabled" &&
            result.reason !== "disabled_in_test"
          ) {
            await recordCommandAuditDeliveryFailure(
              input,
              commandName || "command",
              result.reason ?? "not_sent",
            );
          }
        })
        .catch(async (error) => {
          const reason = error instanceof Error ? error.message : String(error);
          console.error("[audit] Discord bot command notification failed", error);
          await recordCommandAuditDeliveryFailure(input, commandName || "command", reason);
        });
      return;
    }
  }

  sendStaffAuditMessage({
    product: "Redmont Market Access",
    action: labelForAction(input.action),
    eventType: input.action,
    actorUserId: input.actorUserId,
    actorDiscordId: input.actorDiscordId,
    actorName:
      !input.actorUserId && !input.actorDiscordId
        ? sourceFor(input) === "cron"
          ? "Treasury poll"
          : sourceFor(input) === "system"
            ? "System"
            : undefined
        : undefined,
    details: safeDetails(input),
    severity: severityFor(input),
    requiresAction: severityFor(input) === "CRITICAL" || severityFor(input) === "WARNING",
    source: sourceFor(input),
    dedupeKey: `robinhood-audit:${input.action}:${input.entityId ?? input.targetUserId ?? "global"}`,
  });
}
