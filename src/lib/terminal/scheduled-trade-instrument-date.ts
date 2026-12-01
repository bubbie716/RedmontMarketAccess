import type { SecurityDetail, TerminalInstrumentKind } from "@/lib/terminal/types";

export type ScheduledTradeInstrumentDate = {
  date: Date;
  raw: string;
  label: "maturity date" | "expiration date";
};

export function getScheduledTradeInstrumentDate(
  instrumentKind: TerminalInstrumentKind,
  security: Pick<SecurityDetail, "bond" | "futures"> | null,
): ScheduledTradeInstrumentDate | null {
  const raw = instrumentKind === "BOND"
    ? security?.bond?.maturityDate ?? null
    : instrumentKind === "FUTURES"
      ? security?.futures?.expirationDate ?? null
      : null;
  if (!raw) return null;

  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    || /^\d{4}-\d{2}-\d{2}T00:00(?::00(?:\.0+)?)?(?:Z|\+00:00)?$/i.test(raw);
  const date = new Date(isDateOnly ? `${raw.slice(0, 10)}T23:59:59.999Z` : raw);
  return {
    date,
    raw,
    label: instrumentKind === "BOND" ? "maturity date" : "expiration date",
  };
}
