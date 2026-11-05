export const TSE_DAILY_MAINTENANCE_MESSAGE =
  "Orders are unavailable during TSE maintenance from 1:00 to 2:00 AM Eastern.";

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
