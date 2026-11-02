const DEFAULT_TREASURY_API_BASE_URL = "https://api.democracycraft.net/economy";

export type TreasuryPlayerAccount = {
  playerUuid: string;
  playerName: string;
};

export type TreasuryTransaction = {
  postingId: string;
  txnId: string;
  amount: string;
  memo: string | null;
  message: string | null;
  settledAt: string;
  initiatorUuid: string | null;
};

export type TreasuryTransactionFeed = {
  nextCursor: string;
  hasMore: boolean;
  items: TreasuryTransaction[];
};

export class TreasuryApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = "TreasuryApiError";
  }
}

function getApiConfig() {
  const token = process.env.ROBINHOOD_TREASURY_BUSINESS_API_KEY?.trim();
  if (!token) throw new TreasuryApiError("Treasury business API is not configured.");

  const baseUrl = (
    process.env.ROBINHOOD_TREASURY_API_BASE_URL?.trim() || DEFAULT_TREASURY_API_BASE_URL
  ).replace(/\/+$/, "");
  return { token, baseUrl };
}

export function isTreasuryBusinessApiConfigured(): boolean {
  return Boolean(process.env.ROBINHOOD_TREASURY_BUSINESS_API_KEY?.trim());
}

async function requestJson<T>(path: string, query?: Record<string, string>): Promise<T> {
  const { token, baseUrl } = getApiConfig();
  const url = new URL(`${baseUrl}/api/v1/${path.replace(/^\/+/, "")}`);
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);

  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
  } catch {
    throw new TreasuryApiError("Treasury API could not be reached.");
  }

  if (!response.ok) {
    const retryAfter = Number(response.headers.get("retry-after"));
    if (response.status === 429) {
      throw new TreasuryApiError(
        "Treasury API rate limit reached.",
        429,
        Number.isFinite(retryAfter) ? retryAfter : null,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new TreasuryApiError("Treasury API rejected the configured business key.", response.status);
    }
    throw new TreasuryApiError("Treasury API returned an unsuccessful response.", response.status);
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new TreasuryApiError("Treasury API returned an invalid response.", response.status);
  }
}

export async function resolveRmaTreasuryAccountId(): Promise<bigint> {
  const override = process.env.ROBINHOOD_TREASURY_BUSINESS_ACCOUNT_ID?.trim();
  if (override && /^\d+$/.test(override)) return BigInt(override);

  const firmName = process.env.ROBINHOOD_TREASURY_FIRM_NAME?.trim() || "RMA";
  const firm = await requestJson<{ defaultAccountId?: number | string }>(
    `firms/${encodeURIComponent(firmName)}`,
  );
  const accountId = firm.defaultAccountId;
  if (accountId == null || !/^\d+$/.test(String(accountId))) {
    throw new TreasuryApiError("The RMA firm has no usable default Treasury account.");
  }
  return BigInt(accountId);
}

export async function lookupTreasuryPlayer(name: string): Promise<TreasuryPlayerAccount> {
  const result = await requestJson<{
    playerUuid?: string | null;
    playerName?: string | null;
  }>("accounts/by-player", { name });
  if (!result.playerUuid || !result.playerName) {
    throw new TreasuryApiError("That Minecraft username could not be verified by Treasury.");
  }
  return {
    playerUuid: result.playerUuid.toLowerCase(),
    playerName: result.playerName,
  };
}

export async function fetchTreasuryTransactionFeed(
  accountId: bigint,
  cursor: bigint,
): Promise<TreasuryTransactionFeed> {
  const result = await requestJson<{
    nextCursor?: number | string;
    hasMore?: boolean;
    items?: Array<{
      postingId?: number | string;
      txnId?: number | string;
      amount?: string;
      memo?: string | null;
      message?: string | null;
      settledAt?: string;
      initiatorUuid?: string | null;
    }>;
  }>(`accounts/${accountId.toString()}/transactions/feed`, {
    since: cursor.toString(),
    limit: "100",
  });

  const items: TreasuryTransaction[] = [];
  for (const row of result.items ?? []) {
    if (
      row.postingId == null ||
      row.txnId == null ||
      typeof row.amount !== "string" ||
      !row.settledAt
    ) {
      continue;
    }
    items.push({
      postingId: String(row.postingId),
      txnId: String(row.txnId),
      amount: row.amount,
      memo: row.memo ?? null,
      message: row.message ?? null,
      settledAt: row.settledAt,
      initiatorUuid: row.initiatorUuid?.toLowerCase() ?? null,
    });
  }

  const nextCursor = result.nextCursor ?? cursor.toString();
  if (!/^\d+$/.test(String(nextCursor))) {
    throw new TreasuryApiError("Treasury API returned an invalid transaction cursor.");
  }
  return { nextCursor: String(nextCursor), hasMore: result.hasMore === true, items };
}
