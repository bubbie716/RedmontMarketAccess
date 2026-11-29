import { createHash, timingSafeEqual } from "node:crypto";

export type MeridianApiScope = "business" | "personal";

export type MeridianTransaction = {
  id: string;
  accountId: string;
  type: string;
  amountCents: number;
  description: string | null;
  createdAt: string;
  settledAt: string | null;
  status: string | null;
  counterpartyName: string | null;
  counterpartyAccountNumber: string | null;
};

export type MeridianApiFailureKind = "unavailable" | "rejected" | "unknown";

export class MeridianApiError extends Error {
  constructor(
    message: string,
    readonly kind: MeridianApiFailureKind,
    readonly status: number | null = null,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = "MeridianApiError";
  }
}

const DEFAULT_MERIDIAN_API_BASE_URL = "https://meridian.joshh.xyz";

function apiBaseUrl(): string {
  return DEFAULT_MERIDIAN_API_BASE_URL;
}

function apiKey(scope: MeridianApiScope): string {
  const key = process.env[
    scope === "business"
      ? "ROBINHOOD_MERIDIAN_BUSINESS_API_KEY"
      : "ROBINHOOD_MERIDIAN_PERSONAL_API_KEY"
  ]?.trim();
  if (!key) throw new MeridianApiError(`Meridian ${scope} API key is not configured.`, "unavailable");
  return key;
}

export function meridianBankAccountId(scope: MeridianApiScope): number {
  const raw = process.env[
    scope === "business"
      ? "ROBINHOOD_MERIDIAN_BUSINESS_BANK_ACCOUNT_ID"
      : "ROBINHOOD_MERIDIAN_PERSONAL_BANK_ACCOUNT_ID"
  ]?.trim();
  const value = Number(raw);
  if (!raw || !Number.isSafeInteger(value) || value <= 0) {
    throw new MeridianApiError(`Meridian ${scope} bank account ID is not configured.`, "unavailable");
  }
  return value;
}

export function isMeridianBusinessApiConfigured(): boolean {
  return Boolean(
    process.env.ROBINHOOD_MERIDIAN_BUSINESS_API_KEY?.trim() &&
      process.env.ROBINHOOD_MERIDIAN_BUSINESS_BANK_ACCOUNT_ID?.trim(),
  );
}

export function isMeridianPersonalApiConfigured(): boolean {
  return Boolean(
    process.env.ROBINHOOD_MERIDIAN_PERSONAL_API_KEY?.trim() &&
      process.env.ROBINHOOD_MERIDIAN_PERSONAL_BANK_ACCOUNT_ID?.trim(),
  );
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function transactionFrom(value: unknown): MeridianTransaction | null {
  const row = record(value);
  const accountId = row?.accountId ?? row?.bankAccountId;
  if (!row || row.id == null || accountId == null) return null;
  const amountCents = Number(row.amountCents);
  const createdAt = typeof row.createdAt === "string" ? row.createdAt : "";
  if (!Number.isSafeInteger(amountCents) || !Number.isFinite(new Date(createdAt).getTime())) return null;
  return {
    id: String(row.id),
    accountId: String(accountId),
    type: typeof row.type === "string" ? row.type : "",
    amountCents,
    description: typeof row.description === "string" ? row.description : null,
    createdAt,
    settledAt: typeof row.settledAt === "string" ? row.settledAt : null,
    status: typeof row.status === "string" ? row.status : null,
    counterpartyName:
      typeof row.counterpartyName === "string"
        ? row.counterpartyName
        : typeof row.senderName === "string"
          ? row.senderName
          : null,
    counterpartyAccountNumber:
      typeof row.counterpartyAccountNumber === "string"
        ? row.counterpartyAccountNumber
        : typeof row.counterpartyAccountNumberMasked === "string"
          ? row.counterpartyAccountNumberMasked
          : typeof row.senderAccountNumber === "string"
            ? row.senderAccountNumber
            : null,
  };
}

async function requestJson<T>(input: {
  scope: MeridianApiScope;
  path: string;
  method?: "GET" | "POST";
  query?: Record<string, string>;
  body?: unknown;
  idempotencyKey?: string;
  timeoutMs?: number;
}): Promise<{ data: T; status: number; headers: Headers }> {
  const method = input.method ?? "GET";
  const url = new URL(`${apiBaseUrl()}/api/v1/${input.path.replace(/^\/+/, "")}`);
  for (const [key, value] of Object.entries(input.query ?? {})) url.searchParams.set(key, value);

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
      signal: AbortSignal.timeout(input.timeoutMs ?? 12_000),
      cache: "no-store",
    });
  } catch {
    throw new MeridianApiError(
      "Meridian could not be reached; the transfer result may need review.",
      method === "GET" ? "unavailable" : "unknown",
    );
  }

  let envelope: Record<string, unknown> | null = null;
  try {
    envelope = record(await response.json());
  } catch {
    // The response body can be empty for an upstream failure.
  }
  if (!response.ok || envelope?.success !== true) {
    const message = typeof envelope?.error === "string" ? envelope.error : "Meridian request failed.";
    const rawRetryAfter = Number(response.headers.get("retry-after"));
    const retryAfterSeconds = Number.isFinite(rawRetryAfter) ? rawRetryAfter : null;
    const kind: MeridianApiFailureKind = method === "GET"
      ? "unavailable"
      : input.path === "withdraw-player" && (response.status === 503 || (response.status === 409 && input.idempotencyKey))
        ? "unavailable"
        : response.status === 502 || response.status >= 500
          ? "unknown"
          : "rejected";
    throw new MeridianApiError(message.slice(0, 240), kind, response.status, retryAfterSeconds);
  }

  const data = record(envelope.data);
  if (!data) {
    throw new MeridianApiError(
      "Meridian returned an incomplete response; the transfer result may need review.",
      method === "GET" ? "unavailable" : "unknown",
      response.status,
    );
  }
  return { data: data as T, status: response.status, headers: response.headers };
}

export async function lookupMeridianAccount(
  accountNumber: string,
  scope: MeridianApiScope = "business",
): Promise<{ accountNumberMasked: string; recipientName: string; recipientKind: string }> {
  if (!/^\d{8}$/.test(accountNumber)) {
    throw new MeridianApiError("Meridian account numbers must be exactly 8 digits.", "rejected");
  }
  const result = await requestJson<{
    accountNumberMasked?: string;
    recipientName?: string;
    recipientKind?: string;
  }>({ scope, path: "recipients/account", query: { accountNumber } });
  if (!result.data.accountNumberMasked || !result.data.recipientName) {
    throw new MeridianApiError("Meridian could not confirm that account recipient.", "unavailable");
  }
  return {
    accountNumberMasked: result.data.accountNumberMasked,
    recipientName: result.data.recipientName,
    recipientKind: result.data.recipientKind ?? "unknown",
  };
}

export async function lookupMeridianPlayer(
  username: string,
  scope: MeridianApiScope = "business",
): Promise<{ recipient: string; recipientUuid: string }> {
  const result = await requestJson<{
    recipient?: string;
    recipientUuid?: string;
  }>({ scope, path: "recipients/player", query: { username } });
  if (!result.data.recipient || !result.data.recipientUuid) {
    throw new MeridianApiError("Meridian could not confirm that Minecraft recipient.", "unavailable");
  }
  return { recipient: result.data.recipient, recipientUuid: result.data.recipientUuid.toLowerCase() };
}

export async function fetchMeridianTransactions(input: {
  scope: MeridianApiScope;
  startDate: string;
  endDate?: string;
  limit?: number;
  offset?: number;
}): Promise<{ transactions: MeridianTransaction[]; total: number }> {
  const result = await requestJson<{
    transactions?: unknown[];
    total?: number;
  }>({
    scope: input.scope,
    path: "transactions",
    query: {
      bankAccountId: String(meridianBankAccountId(input.scope)),
      startDate: input.startDate,
      ...(input.endDate ? { endDate: input.endDate } : {}),
      limit: String(Math.min(Math.max(input.limit ?? 200, 1), 200)),
      offset: String(Math.max(input.offset ?? 0, 0)),
    },
  });
  return {
    transactions: (result.data.transactions ?? []).map(transactionFrom).filter((tx): tx is MeridianTransaction => Boolean(tx)),
    total: Number.isSafeInteger(Number(result.data.total)) ? Number(result.data.total) : 0,
  };
}

function transactionId(value: unknown): string {
  if (value == null || !/^\d+$/.test(String(value))) {
    throw new MeridianApiError("Meridian did not confirm the transaction ID.", "unknown");
  }
  return String(value);
}

export async function withdrawMeridianToPlayer(input: {
  scope: MeridianApiScope;
  toPlayer: string;
  amountCents: number;
  memo: string;
  idempotencyKey: string;
}): Promise<{ transactionId: string }> {
  const result = await requestJson<{ transactionId?: unknown }>({
    scope: input.scope,
    path: "withdraw-player",
    method: "POST",
    idempotencyKey: input.idempotencyKey,
    timeoutMs: 45_000,
    body: {
      bankAccountId: meridianBankAccountId(input.scope),
      toPlayer: input.toPlayer,
      amountCents: input.amountCents,
      memo: input.memo.slice(0, 140),
    },
  });
  return { transactionId: transactionId(result.data.transactionId) };
}

export async function transferMeridianToAccount(input: {
  scope: MeridianApiScope;
  toAccountNumber?: string;
  toBankAccountId?: number;
  amountCents: number;
  memo: string;
}): Promise<{ transactionId: string; recipientName: string | null }> {
  if ((!input.toAccountNumber && !input.toBankAccountId) || (input.toAccountNumber && input.toBankAccountId)) {
    throw new MeridianApiError("Choose one Meridian recipient account.", "rejected");
  }
  if (input.toAccountNumber && !/^\d{8}$/.test(input.toAccountNumber)) {
    throw new MeridianApiError("Meridian account numbers must be exactly 8 digits.", "rejected");
  }
  if (input.toBankAccountId !== undefined && (!Number.isSafeInteger(input.toBankAccountId) || input.toBankAccountId <= 0)) {
    throw new MeridianApiError("Choose a valid Meridian bank account.", "rejected");
  }
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) {
    throw new MeridianApiError("Enter a valid transfer amount.", "rejected");
  }
  const result = await requestJson<{ transactionId?: unknown; recipientName?: string }>({
    scope: input.scope,
    path: "transfer",
    method: "POST",
    timeoutMs: 18_000,
    body: {
      fromBankAccountId: meridianBankAccountId(input.scope),
      ...(input.toAccountNumber ? { toAccountNumber: input.toAccountNumber } : { toBankAccountId: input.toBankAccountId }),
      amountCents: input.amountCents,
      memo: input.memo.slice(0, 140),
    },
  });
  return {
    transactionId: transactionId(result.data.transactionId),
    recipientName: typeof result.data.recipientName === "string" ? result.data.recipientName : null,
  };
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const value of bytes) binary += String.fromCharCode(value);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + (padded.length % 4 ? "=".repeat(4 - (padded.length % 4)) : ""));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function meridianEncryptionKey(): Promise<CryptoKey> {
  // Reuse the site's already-required high-entropy session secret so Meridian
  // account linking does not need another deployment variable.
  const secret = process.env.ROBINHOOD_SESSION_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new MeridianApiError("Meridian account encryption is not configured.", "unavailable");
  }
  const raw = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`rma:meridian-account-number:v1:${secret}`),
  );
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptMeridianAccountNumber(accountNumber: string): Promise<string> {
  const key = await meridianEncryptionKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(accountNumber),
  );
  return `v1.${base64Url(iv)}.${base64Url(new Uint8Array(ciphertext))}`;
}

export async function decryptMeridianAccountNumber(value: string): Promise<string> {
  const [version, ivPart, ciphertextPart] = value.split(".");
  if (version !== "v1" || !ivPart || !ciphertextPart) {
    throw new MeridianApiError("The saved Meridian account number cannot be decrypted.", "unavailable");
  }
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64Url(ivPart) },
      await meridianEncryptionKey(),
      fromBase64Url(ciphertextPart),
    );
    return new TextDecoder().decode(plaintext);
  } catch {
    throw new MeridianApiError("The saved Meridian account number cannot be decrypted.", "unavailable");
  }
}

export function meridianIdempotencyKey(value: string): string {
  const hex = createHash("sha256").update(value).digest("hex").slice(0, 32).split("");
  hex[12] = "5";
  hex[16] = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  const raw = hex.join("");
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20)}`;
}

export function isSharedSecretValid(candidate: string | null, expected: string | undefined): boolean {
  if (!candidate || !expected) return false;
  const left = Buffer.from(candidate);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}
