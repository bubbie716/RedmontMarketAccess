const DEFAULT_TREASURY_API_BASE_URL = "https://api.democracycraft.net/economy";

export type TreasuryRoutingApiFailureKind = "unavailable" | "rejected" | "unknown";

export class TreasuryRoutingApiError extends Error {
  constructor(
    message: string,
    readonly kind: TreasuryRoutingApiFailureKind,
    readonly status: number | null = null,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = "TreasuryRoutingApiError";
  }
}

export type TreasuryKeyIdentity = {
  ownerUuid: string;
  keyType: string;
  accountId: string;
};

export type TreasuryPlayerIdentity = {
  playerUuid: string;
  playerName: string;
  accountId: string;
};

export type TreasuryFirmIdentity = {
  firmId: string;
  displayName: string;
};

export type TreasuryTransferResult = {
  transactionId: string;
  settledAt: string;
};

function apiBaseUrl(): string {
  return (
    process.env.ROBINHOOD_TREASURY_API_BASE_URL?.trim() || DEFAULT_TREASURY_API_BASE_URL
  ).replace(/\/+$/, "");
}

function apiKey(scope: "business" | "personal"): string {
  const key = process.env[
    scope === "business"
      ? "ROBINHOOD_TREASURY_BUSINESS_API_KEY"
      : "ROBINHOOD_TREASURY_PERSONAL_API_KEY"
  ]?.trim();
  if (!key) {
    throw new TreasuryRoutingApiError(
      `Treasury ${scope} API is not configured.`,
      "unavailable",
    );
  }
  return key;
}

export function isTreasuryDepositRoutingConfigured(): boolean {
  return Boolean(
    process.env.ROBINHOOD_TREASURY_BUSINESS_API_KEY?.trim() &&
      process.env.ROBINHOOD_TREASURY_PERSONAL_API_KEY?.trim(),
  );
}

async function requestJson<T>(input: {
  scope: "business" | "personal";
  path: string;
  method?: "GET" | "POST";
  body?: unknown;
  idempotencyKey?: string;
  query?: Record<string, string>;
}): Promise<T> {
  const method = input.method ?? "GET";
  const url = new URL(`${apiBaseUrl()}/api/v1/${input.path.replace(/^\/+/, "")}`);
  for (const [key, value] of Object.entries(input.query ?? {})) {
    url.searchParams.set(key, value);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${apiKey(input.scope)}`,
        ...(input.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey } : {}),
      },
      ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
  } catch {
    throw new TreasuryRoutingApiError(
      "Treasury API could not be reached.",
      method === "GET" ? "unavailable" : "unknown",
    );
  }

  if (!response.ok) {
    const rawRetryAfter = Number(response.headers.get("retry-after"));
    const retryAfterSeconds = Number.isFinite(rawRetryAfter) ? rawRetryAfter : null;
    if (
      response.status === 401 ||
      response.status === 403 ||
      response.status === 429 ||
      response.status >= 500
    ) {
      throw new TreasuryRoutingApiError(
        "Treasury API is temporarily unavailable.",
        method === "GET" ? "unavailable" : "unknown",
        response.status,
        retryAfterSeconds,
      );
    }
    throw new TreasuryRoutingApiError(
      "Treasury rejected this transfer request.",
      "rejected",
      response.status,
    );
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new TreasuryRoutingApiError(
      "Treasury returned an unreadable response.",
      method === "GET" ? "unavailable" : "unknown",
      response.status,
    );
  }
}

export async function fetchTreasuryDepositRoutingIdentities(
  custodianPlayerName: string,
): Promise<{ personal: TreasuryKeyIdentity; custodian: TreasuryPlayerIdentity }> {
  const [personal, custodian] = await Promise.all([
    requestJson<{
      ownerUuid?: string | null;
      keyType?: string | null;
      accountId?: number | string | null;
    }>({ scope: "personal", path: "auth/me" }),
    requestJson<{
      playerUuid?: string | null;
      playerName?: string | null;
      accountId?: number | string | null;
    }>({
      scope: "business",
      path: "accounts/by-player",
      query: { name: custodianPlayerName },
    }),
  ]);

  if (
    !personal.ownerUuid ||
    !personal.keyType ||
    personal.accountId == null ||
    !custodian.playerUuid ||
    !custodian.playerName ||
    custodian.accountId == null
  ) {
    throw new TreasuryRoutingApiError(
      "Treasury returned incomplete account identity information.",
      "unavailable",
    );
  }

  return {
    personal: {
      ownerUuid: personal.ownerUuid.toLowerCase(),
      keyType: personal.keyType.toUpperCase(),
      accountId: String(personal.accountId),
    },
    custodian: {
      playerUuid: custodian.playerUuid.toLowerCase(),
      playerName: custodian.playerName,
      accountId: String(custodian.accountId),
    },
  };
}

export async function fetchTreasuryFirmIdentity(
  firmName: string,
): Promise<TreasuryFirmIdentity> {
  const result = await requestJson<{
    firmId?: number | string | null;
    displayName?: string | null;
  }>({
    scope: "business",
    path: `firms/${encodeURIComponent(firmName)}`,
  });
  if (result.firmId == null || !result.displayName) {
    throw new TreasuryRoutingApiError(
      "Treasury returned incomplete firm information.",
      "unavailable",
    );
  }
  return { firmId: String(result.firmId), displayName: result.displayName };
}

function normalizeTransferResult(
  result: { txnId?: number | string | null; settledAt?: string | null },
  status: number,
): TreasuryTransferResult {
  if (
    result.txnId == null ||
    !/^\d+$/.test(String(result.txnId)) ||
    !result.settledAt ||
    !Number.isFinite(new Date(result.settledAt).getTime())
  ) {
    throw new TreasuryRoutingApiError(
      "Treasury did not confirm whether the transfer completed.",
      "unknown",
      status,
    );
  }
  return { transactionId: String(result.txnId), settledAt: result.settledAt };
}

export async function transferBusinessFundsToPlayer(input: {
  fromAccountId: bigint;
  toPlayerName: string;
  amount: string;
  idempotencyKey: string;
}): Promise<TreasuryTransferResult> {
  const fromAccountId = Number(input.fromAccountId);
  if (!Number.isSafeInteger(fromAccountId)) {
    throw new TreasuryRoutingApiError(
      "The RMA business Treasury account ID is outside the supported range.",
      "rejected",
    );
  }
  const result = await requestJson<{
    txnId?: number | string | null;
    settledAt?: string | null;
  }>({
    scope: "business",
    path: "transfers/to-player",
    method: "POST",
    idempotencyKey: input.idempotencyKey,
    body: {
      fromAccountId,
      toPlayerName: input.toPlayerName,
      amount: input.amount,
    },
  });
  return normalizeTransferResult(result, 200);
}

export async function transferBusinessFundsToFirm(input: {
  fromAccountId: bigint;
  toFirm: string;
  amount: string;
  idempotencyKey: string;
}): Promise<TreasuryTransferResult> {
  const fromAccountId = Number(input.fromAccountId);
  if (!Number.isSafeInteger(fromAccountId)) {
    throw new TreasuryRoutingApiError(
      "The RMA business Treasury account ID is outside the supported range.",
      "rejected",
    );
  }
  const toFirm = input.toFirm.trim();
  if (!toFirm) {
    throw new TreasuryRoutingApiError("A destination firm is required.", "rejected");
  }
  const result = await requestJson<{
    txnId?: number | string | null;
    settledAt?: string | null;
  }>({
    scope: "business",
    path: "transfers/to-firm",
    method: "POST",
    idempotencyKey: input.idempotencyKey,
    body: {
      fromAccountId,
      toFirm,
      amount: input.amount,
    },
  });
  return normalizeTransferResult(result, 200);
}

export async function transferPersonalFundsToFirm(input: {
  toFirm: string;
  amount: string;
  idempotencyKey: string;
}): Promise<TreasuryTransferResult> {
  const result = await requestJson<{
    txnId?: number | string | null;
    settledAt?: string | null;
  }>({
    scope: "personal",
    path: "transfers/to-firm",
    method: "POST",
    idempotencyKey: input.idempotencyKey,
    body: {
      toFirm: input.toFirm,
      amount: input.amount,
    },
  });
  return normalizeTransferResult(result, 200);
}
