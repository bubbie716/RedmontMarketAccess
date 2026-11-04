const DEFAULT_TSE_API_BASE_URL = "https://market.installe.us";

export class TseCustodyApiError extends Error {
  constructor(
    message: string,
    readonly unavailable: boolean,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = "TseCustodyApiError";
  }
}

export type TseCustodyCashBalance = {
  accountId: string;
  cashCents: number;
};

export function isTseCustodyApiConfigured(): boolean {
  return Boolean(process.env.ROBINHOOD_TSE_CUSTODY_API_KEY?.trim());
}

function parseCashCents(value: string): number | null {
  const normalized = value.trim();
  if (!/^(?:0|[1-9]\d{0,14})(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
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
    response = await fetch(`${baseUrl}/api/v1/account`, {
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
    balances?: Array<{ asset?: string | null; balance?: string | null }>;
  };
  try {
    result = (await response.json()) as typeof result;
  } catch {
    throw new TseCustodyApiError("The TSE custody API returned an invalid balance response.", true, response.status);
  }

  if (!result.account_id || !Array.isArray(result.balances)) {
    throw new TseCustodyApiError("The TSE custody API returned incomplete account balances.", true, response.status);
  }

  const expectedAccountId = process.env.ROBINHOOD_TSE_CUSTODY_ACCOUNT_ID?.trim();
  if (expectedAccountId && expectedAccountId.toLowerCase() !== result.account_id.toLowerCase()) {
    throw new TseCustodyApiError("The TSE API key does not match the configured custody account.", true);
  }

  const cashBalance = result.balances.find((balance) => balance.asset?.toUpperCase() === "CASH");
  const cashCents = cashBalance ? parseCashCents(cashBalance.balance ?? "") : 0;
  if (cashCents == null) {
    throw new TseCustodyApiError("The TSE custody account returned an invalid cash balance.", true, response.status);
  }

  return { accountId: result.account_id, cashCents };
}
