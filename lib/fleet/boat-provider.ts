import type { CreateMachineRequest, SandboxProvider } from "./types";

const DEFAULT_BASE_URL = "https://boat.dev/api/v1";
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_CREATE_ATTEMPTS = 1;
const MAX_IDEMPOTENCY_KEY_LENGTH = 255;
const MAX_LABELS = 20;
const LABEL_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,62}$/;
const textEncoder = new TextEncoder();

type JsonObject = Record<string, unknown>;

export type BoatProviderConfig = {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxCreateAttempts?: number;
  noEnv?: boolean;
  fetchImplementation?: typeof fetch;
  runId?: string;
};

export type BoatSandboxStatus = {
  id: string;
  state: string;
  error: string | null;
  stop: {
    id: string | undefined;
    status: string | undefined;
  } | undefined;
  labels: Record<string, string>;
};

export type BoatListOptions = {
  limit?: number;
  labels?: Record<string, string>;
  maxPages?: number;
};

export type BoatSandboxSummary = {
  id: string;
  state: string;
  labels: Record<string, string>;
};

export class BoatApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly boatMessage: string;
  readonly retryAfterSeconds: number | undefined;
  readonly requestId: string | undefined;
  readonly details: unknown;

  constructor(input: {
    status: number;
    code: string;
    message: string;
    retryAfterSeconds?: number;
    requestId?: string;
    details?: unknown;
  }) {
    super(`Boat API ${input.status} ${input.code}: ${input.message}`);
    this.name = "BoatApiError";
    this.status = input.status;
    this.code = input.code;
    this.boatMessage = input.message;
    this.retryAfterSeconds = input.retryAfterSeconds;
    this.requestId = input.requestId;
    this.details = input.details;
  }
}

function asObject(value: unknown): JsonObject | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return value as JsonObject;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function retryAfterFromBody(body: unknown): number | undefined {
  const object = asObject(body);
  if (!object) return undefined;
  const nestedError = asObject(object.error);
  const details = nestedError ? asObject(nestedError.details) : undefined;
  return numberValue(object.retryAfterSeconds) ?? numberValue(object.retryAfter) ?? (details ? numberValue(details.retryAfterSeconds) ?? numberValue(details.retryAfter) : undefined);
}

function retryAfterFromHeader(headers: Headers): number | undefined {
  const value = headers.get("retry-after")?.trim();
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  const dateMs = Date.parse(value);
  if (!Number.isNaN(dateMs)) return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
  return undefined;
}

function errorFromResponse(response: Response, body: unknown): BoatApiError {
  const object = asObject(body);
  const nestedError = object ? asObject(object.error) : undefined;
  const code = stringValue(object?.code) ?? stringValue(nestedError?.code) ?? `http_${response.status}`;
  const message = stringValue(object?.message) ?? stringValue(nestedError?.message) ?? (response.statusText || "Boat request failed.");
  const retryAfterSeconds = retryAfterFromBody(body) ?? retryAfterFromHeader(response.headers);
  const requestId = stringValue(object?.requestId) ?? stringValue(nestedError?.requestId);
  return new BoatApiError({
    status: response.status,
    code,
    message,
    retryAfterSeconds,
    requestId,
    details: nestedError?.details,
  });
}

async function parseResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.length === 0) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function isAbortError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "name" in error && (error as { name?: unknown }).name === "AbortError";
}

function isRetryableCreateError(error: unknown): boolean {
  if (!(error instanceof BoatApiError)) return true;
  if (error.status === 429 || error.status >= 500) return true;
  return error.status === 409 && error.code === "idempotency_in_progress";
}

function retryDelayMs(error: unknown, attempt: number): number {
  if (error instanceof BoatApiError && error.retryAfterSeconds !== undefined) {
    return Math.max(0, error.retryAfterSeconds * 1000);
  }
  return Math.min(5_000, 500 * 2 ** (attempt - 1));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function validLabelValue(value: string): boolean {
  return textEncoder.encode(value).length <= 256;
}

function stringRecord(value: unknown): Record<string, string> {
  const object = asObject(value);
  const result: Record<string, string> = {};
  if (!object) return result;
  for (const [key, entry] of Object.entries(object)) {
    if (typeof entry === "string") result[key] = entry;
  }
  return result;
}

function requestLabels(request: CreateMachineRequest, runId: string | undefined): Record<string, string> {
  const labels: Record<string, string> = {};
  const candidates: Record<string, string> = {
    "fleetguard.job-id": request.jobId,
    "fleetguard.user-id": request.userId,
    "fleetguard.rogue": request.rogue ? "true" : "false",
    "fleetguard.sequence": String(request.sequence),
    ...(runId ? { "fleetguard.run-id": runId } : {}),
  };

  for (const [key, value] of Object.entries(candidates)) {
    if (Object.keys(labels).length >= MAX_LABELS) break;
    if (!LABEL_KEY_PATTERN.test(key) || !validLabelValue(value)) continue;
    labels[key] = value;
  }
  return labels;
}

function positiveNumber(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? Math.max(1, Math.floor(value)) : fallback;
}

function validateBaseUrl(value: string): string {
  const trimmed = value.replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("BoatProvider baseUrl must be a valid absolute URL.");
  }
  if (parsed.username || parsed.password) throw new Error("BoatProvider baseUrl must not contain userinfo.");
  const loopback = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]" || parsed.hostname === "::1";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && loopback)) {
    throw new Error("BoatProvider baseUrl must use HTTPS, except for loopback test servers.");
  }
  return trimmed;
}

export class BoatProvider implements SandboxProvider {
  kind = "boat" as const;

  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxCreateAttempts: number;
  private readonly noEnv: boolean;
  private readonly fetchImplementation: typeof fetch;
  private readonly runId: string | undefined;

  constructor(config: BoatProviderConfig) {
    if (!config.apiKey) throw new Error("BoatProvider requires config.apiKey.");
    this.apiKey = config.apiKey;
    this.baseUrl = validateBaseUrl(config.baseUrl ?? DEFAULT_BASE_URL);
    this.timeoutMs = positiveNumber(config.timeoutMs, DEFAULT_TIMEOUT_MS);
    this.maxCreateAttempts = positiveInteger(config.maxCreateAttempts, DEFAULT_MAX_CREATE_ATTEMPTS);
    this.noEnv = config.noEnv ?? true;
    this.fetchImplementation = config.fetchImplementation ?? ((input, init) => fetch(input, init));
    this.runId = config.runId;
  }

  async create(request: CreateMachineRequest): Promise<{ externalId: string }> {
    const idempotencyKey = request.idempotencyKey;
    if (idempotencyKey.length === 0 || idempotencyKey.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
      throw new Error("Boat idempotencyKey must be between 1 and 255 characters.");
    }

    let attempt = 0;
    while (true) {
      attempt += 1;
      try {
        return await this.createOnce(request, idempotencyKey);
      } catch (error) {
        if (attempt >= this.maxCreateAttempts || !isRetryableCreateError(error)) throw error;
        await sleep(retryDelayMs(error, attempt));
      }
    }
  }

  async stop(externalId: string, options: { force?: boolean } = {}): Promise<void> {
    if (!externalId) throw new Error("BoatProvider stop requires externalId.");
    await this.request(`/sandboxes/${encodeURIComponent(externalId)}/stop`, {
      method: "POST",
      body: options.force ? { force: true } : undefined,
    });
  }

  async status(externalId: string): Promise<BoatSandboxStatus> {
    if (!externalId) throw new Error("BoatProvider status requires externalId.");
    const { response, body } = await this.request(`/sandboxes/${encodeURIComponent(externalId)}`, { method: "GET" });
    const object = asObject(body);
    const sandbox = object ? asObject(object.sandbox) : undefined;
    const id = sandbox ? stringValue(sandbox.id) : undefined;
    const state = sandbox ? stringValue(sandbox.state) : undefined;
    if (!id || !state) {
      throw new BoatApiError({
        status: response.status,
        code: "invalid_response",
        message: "Boat status response did not include sandbox.id and sandbox.state.",
      });
    }

    const stop = sandbox ? asObject(sandbox.stop) : undefined;
    return {
      id,
      state,
      error: sandbox && typeof sandbox.error === "string" ? sandbox.error : null,
      stop: stop
        ? {
            id: stringValue(stop.id),
            status: stringValue(stop.status),
          }
        : undefined,
      labels: stringRecord(sandbox?.labels),
    };
  }

  async listSandboxes(options: BoatListOptions = {}): Promise<BoatSandboxSummary[]> {
    const boundedLimit = Math.min(200, positiveInteger(options.limit, 200));
    const maxPages = positiveInteger(options.maxPages, 20);
    const results: BoatSandboxSummary[] = [];
    let cursor: string | undefined;

    for (let page = 0; page < maxPages; page += 1) {
      const query = new URLSearchParams({ limit: String(boundedLimit), include: "labels" });
      if (cursor) query.set("cursor", cursor);
      for (const [key, value] of Object.entries(options.labels ?? {})) {
        query.append("label", `${key}=${value}`);
      }
      const { response, body } = await this.request(`/sandboxes?${query.toString()}`, { method: "GET" });
      const object = asObject(body);
      if (!object || !Array.isArray(object.sandboxes)) {
        throw new BoatApiError({
          status: response.status,
          code: "invalid_response",
          message: "Boat list response did not include a sandboxes array.",
        });
      }
      results.push(...object.sandboxes.map((entry) => {
        const sandbox = asObject(entry);
        const id = sandbox ? stringValue(sandbox.id) : undefined;
        const state = sandbox ? stringValue(sandbox.state) : undefined;
        if (!id || !state) {
          throw new BoatApiError({
            status: response.status,
            code: "invalid_response",
            message: "Boat list response included a sandbox without id and state.",
          });
        }
        return { id, state, labels: stringRecord(sandbox?.labels) };
      }));

      const pageInfo = asObject(object.pageInfo);
      if (pageInfo?.hasMore !== true) return results;
      cursor = stringValue(pageInfo.nextCursor);
      if (!cursor) {
        throw new BoatApiError({
          status: response.status,
          code: "invalid_response",
          message: "Boat list response indicated more pages without pageInfo.nextCursor.",
        });
      }
    }

    throw new BoatApiError({
      status: 500,
      code: "pagination_limit_exceeded",
      message: `Boat list pagination exceeded ${maxPages} pages; refusing to treat inventory as complete.`,
    });
  }

  async listRunSandboxes(): Promise<BoatSandboxSummary[]> {
    if (!this.runId) {
      throw new BoatApiError({
        status: 500,
        code: "run_id_missing",
        message: "BoatProvider cannot reconcile run inventory without runId.",
      });
    }
    return this.listSandboxes({ labels: { "fleetguard.run-id": this.runId }, maxPages: 20 });
  }

  private async createOnce(request: CreateMachineRequest, idempotencyKey: string): Promise<{ externalId: string }> {
    const labels = requestLabels(request, this.runId);
    const requestBody: JsonObject = {
      type: request.size,
      ttlSeconds: request.ttlSeconds,
      noEnv: this.noEnv,
    };
    if (Object.keys(labels).length > 0) requestBody.labels = labels;

    const { response, body } = await this.request("/sandboxes", {
      method: "POST",
      body: requestBody,
      headers: {
        "Idempotency-Key": idempotencyKey,
      },
    });
    const object = asObject(body);
    const sandbox = object ? asObject(object.sandbox) : undefined;
    const externalId = sandbox ? stringValue(sandbox.id) : undefined;
    if (!externalId) {
      throw new BoatApiError({
        status: response.status,
        code: "invalid_response",
        message: "Boat create response did not include sandbox.id.",
      });
    }
    return { externalId };
  }

  private async request(
    path: string,
    options: {
      method: "GET" | "POST";
      body?: JsonObject;
      headers?: Record<string, string>;
    },
  ): Promise<{ response: Response; body: unknown }> {
    const headers = new Headers({
      Accept: "application/json",
      Authorization: `Bearer ${this.apiKey}`,
    });
    if (options.body !== undefined) headers.set("Content-Type", "application/json");
    for (const [name, value] of Object.entries(options.headers ?? {})) {
      headers.set(name, value);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImplementation(`${this.baseUrl}${path}`, {
        method: options.method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
      });
      const body = await parseResponseBody(response);
      if (!response.ok || asObject(body)?.ok === false) throw errorFromResponse(response, body);
      return { response, body };
    } catch (error) {
      if (isAbortError(error)) throw new Error(`Boat API request timed out after ${this.timeoutMs}ms.`);
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
}
