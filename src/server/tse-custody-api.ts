const DEFAULT_TSE_API_BASE_URL = "https://market.installe.us";

export class TseCustodyApiError extends Error {
  constructor(
    message: string,
    readonly unavailable: boolean,
    readonly status: number | null = null,
    readonly safeDetail: string | null = null,
  ) {
    super(message);
    this.name = "TseCustodyApiError";
  }
}

export type TseCustodyCashBalance = {
  accountId: string;
  cashCents: number;
};

export type TseCustodyAccountHistory = {
  accountId: string | null;
  entries: unknown[];
};

export function isTseCustodyApiConfigured(): boolean {
  return Boolean(process.env.ROBINHOOD_TSE_CUSTODY_API_KEY?.trim());
}

function parseCashCents(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  const match = normalized.match(/^(0|[1-9]\d{0,14})(?:\.(\d{1,8}))?$/);
  if (!match) return null;

  const [, whole, fraction = ""] = match;
  if (/[^0]/.test(fraction.slice(2))) return null;

  const cents = Number(whole) * 100 + Number(fraction.slice(0, 2).padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
}

function describeCashBalanceFormat(value: unknown): string {
  if (typeof value !== "string") return `type=${typeof value}`;
  const fraction = value.match(/\.(\d+)$/)?.[1];
  return [
    "type=string",
    `length=${value.length}`,
    `currency_symbol=${/[$€£]/.test(value)}`,
    `group_separator=${value.includes(",")}`,
    `decimal_places=${fraction?.length ?? 0}`,
    `subcent_nonzero=${Boolean(fraction && /[1-9]/.test(fraction.slice(2)))}`,
    `surrounding_whitespace=${value !== value.trim()}`,
  ].join(",");
}

export async function fetchTseCustodyCashBalance(): Promise<TseCustodyCashBalance> {
  const apiKey = process.env.ROBINHOOD_TSE_CUSTODY_API_KEY?.trim();
  if (!apiKey) {
    throw new TseCustodyApiError("The TSE custody API is not configured.", true);
  }

  const baseUrl = (
    process.env.ROBINHOOD_TSE_API_BASE_URL?.trim() || DEFAULT_TSE_API_BASE_URL
  ).replace(/\/+$/, "");
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/v1/account/portfolio`, {
      method: "GET",
      headers: { Accept: "application/json", "X-API-Key": apiKey },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
  } catch {
    throw new TseCustodyApiError("The TSE custody API could not be reached.", true);
  }

  if (!response.ok) {
    throw new TseCustodyApiError(
      response.status === 401 || response.status === 403
        ? "The TSE API rejected the configured custody key."
        : "The TSE custody API returned an unsuccessful response.",
      response.status === 401 || response.status === 403 || response.status === 429 || response.status >= 500,
      response.status,
    );
  }

  let result: {
    account_id?: string | null;
    cash_balance?: string | null;
  };
  try {
    result = (await response.json()) as typeof result;
  } catch {
    throw new TseCustodyApiError("The TSE custody API returned an invalid balance response.", true, response.status);
  }

  if (!result.account_id || result.cash_balance == null) {
    throw new TseCustodyApiError("The TSE custody API returned an incomplete portfolio balance.", true, response.status);
  }

  const expectedAccountId = process.env.ROBINHOOD_TSE_CUSTODY_ACCOUNT_ID?.trim();
  if (expectedAccountId && expectedAccountId.toLowerCase() !== result.account_id.toLowerCase()) {
    throw new TseCustodyApiError("The TSE API key does not match the configured custody account.", true);
  }

  const cashCents = parseCashCents(result.cash_balance);
  if (cashCents == null) {
    throw new TseCustodyApiError(
      "The TSE custody account returned an invalid cash balance.",
      true,
      response.status,
      describeCashBalanceFormat(result.cash_balance),
    );
  }

  return { accountId: result.account_id, cashCents };
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function findHistoryEntries(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  const root = record(value);
  if (!root) return null;
  for (const key of ["entries", "items", "transactions", "history", "ledger_entries"]) {
    if (Array.isArray(root[key])) return root[key] as unknown[];
  }
  for (const key of ["data", "result"]) {
    if (Array.isArray(root[key])) return root[key] as unknown[];
    const nested = record(root[key]);
    if (!nested) continue;
    for (const nestedKey of ["entries", "items", "transactions", "history", "ledger_entries"]) {
      if (Array.isArray(nested[nestedKey])) return nested[nestedKey] as unknown[];
    }
  }
  return null;
}

/** Reads the current custody account's settled ledger entries without changing anything. */
export async function fetchTseCustodyAccountHistory(
  limit = 100,
  offset = 0,
): Promise<TseCustodyAccountHistory> {
  const apiKey = process.env.ROBINHOOD_TSE_CUSTODY_API_KEY?.trim();
  if (!apiKey) {
    throw new TseCustodyApiError("The TSE custody API is not configured.", true);
  }

  const baseUrl = (
    process.env.ROBINHOOD_TSE_API_BASE_URL?.trim() || DEFAULT_TSE_API_BASE_URL
  ).replace(/\/+$/, "");
  let response: Response;
  try {
    response = await fetch(
      `${baseUrl}/api/v1/account/history?limit=${Math.max(1, Math.min(100, Math.floor(limit)))}&offset=${Math.max(0, Math.floor(offset))}`,
      {
        method: "GET",
        headers: { Accept: "application/json", "X-API-Key": apiKey },
        signal: AbortSignal.timeout(12_000),
        cache: "no-store",
      },
    );
  } catch {
    throw new TseCustodyApiError("The TSE custody account history could not be reached.", true);
  }

  if (!response.ok) {
    throw new TseCustodyApiError(
      response.status === 401 || response.status === 403
        ? "The TSE API rejected the configured custody key for account history."
        : "The TSE custody account history returned an unsuccessful response.",
      response.status === 401 || response.status === 403 || response.status === 429 || response.status >= 500,
      response.status,
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new TseCustodyApiError("The TSE custody account history returned invalid JSON.", true, response.status);
  }

  const entries = findHistoryEntries(payload);
  if (!entries) {
    throw new TseCustodyApiError("The TSE custody account history response did not contain a transaction list.", true, response.status);
  }

  const root = record(payload);
  const accountId = root?.account_id ?? root?.accountId;
  return {
    accountId: typeof accountId === "string" && accountId.trim() ? accountId.trim() : null,
    entries,
  };
}
