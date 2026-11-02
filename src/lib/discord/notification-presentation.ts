/** Redmont Market Access Discord notification colors and status-aware legacy embed accent. */
export const ROBINHOOD_NOTIFICATION_COLORS = {
  brand: 0x0f1729,
  success: 0x047857,
  pending: 0xb45309,
  error: 0x9c433b,
} as const;

export function notificationColorForTitle(title: string): number {
  const normalized = title.toLowerCase();
  if (normalized.includes("denied") || normalized.includes("declined")) {
    return ROBINHOOD_NOTIFICATION_COLORS.error;
  }
  if (
    normalized.includes("approved") ||
    normalized.includes("complete") ||
    normalized.includes("received") ||
    normalized.includes("sent")
  ) {
    return normalized.includes("submitted")
      ? ROBINHOOD_NOTIFICATION_COLORS.pending
      : ROBINHOOD_NOTIFICATION_COLORS.success;
  }
  if (normalized.includes("submitted") || normalized.includes("pending")) {
    return ROBINHOOD_NOTIFICATION_COLORS.pending;
  }
  return ROBINHOOD_NOTIFICATION_COLORS.brand;
}
