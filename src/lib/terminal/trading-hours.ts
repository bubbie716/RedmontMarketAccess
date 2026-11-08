import { parseScheduledDateTime, wallClockInEasternTime } from "@/lib/scheduled-datetime";

export const TSE_DAILY_MAINTENANCE_MESSAGE =
  "Orders are unavailable during TSE maintenance from 1:00 to 2:00 AM Eastern.";

/** TSE's daily performance window starts when trading resumes at 2:00 AM Eastern. */
export function tseTradingDayStart(now = new Date()): Date {
  const eastern = wallClockInEasternTime(now);
  const dayOffset = eastern.hour < 2 ? -1 : 0;
  const date = new Date(
    Date.UTC(eastern.year, eastern.month - 1, eastern.day + dayOffset),
  ).toISOString().slice(0, 10);

  try {
    return parseScheduledDateTime(date, "02:00");
  } catch {
    // At the spring DST transition, 2:00 AM Eastern does not exist; trading
    // resumes at 3:00 AM on that date.
    return parseScheduledDateTime(date, "03:00");
  }
}

export function isTseDailyMaintenanceWindow(now = new Date()): boolean {
  const hour = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    hourCycle: "h23",
  }).format(now);
  return Number(hour) === 1;
}

export function nextTseMaintenanceRetryAt(now: Date): Date {
  return new Date((Math.floor(now.getTime() / 60_000) + 1) * 60_000);
}
