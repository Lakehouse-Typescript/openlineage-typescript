import type { OpenLineageEvent } from "./types.js";
import { capturesOnCall, serializeBatch, serializeEvent } from "./serialize-event.js";
import {
  OpenLineageAbortError,
  OpenLineageHttpError,
  OpenLineageTimeoutError,
  OpenLineageTransportError,
  throwIfAborted,
  type BatchEmitResponse,
  type EmitOptions,
  type EventTransport,
} from "./transport.js";

export interface HttpTransportOptions {
  /** Base URL for the OpenLineage endpoint, such as `http://localhost:5000`. */
  url: string;
  /** Path appended to `url`; defaults to `/api/v1/lineage`. */
  endpoint?: string;
  /** Path appended to `url`; defaults to `/api/v1/lineage/batch`. */
  batchEndpoint?: string;
  /** Optional bearer token sent as an Authorization header. */
  apiKey?: string;
  /** Additional request headers. */
  headers?: HeadersInit;
  /** Request timeout in milliseconds. Set to `0` to disable the timeout. */
  timeoutMs?: number;
  /** Number of retries for transient HTTP responses. Defaults to 2. */
  maxRetries?: number;
  /** Initial retry delay in milliseconds. Defaults to 100. */
  retryDelayMs?: number;
  /** Maximum concurrent requests, including retries. Defaults to 16. */
  maxConcurrentRequests?: number;
  /** Fetch implementation; defaults to `globalThis.fetch`. */
  fetch?: typeof globalThis.fetch;
  /** In-process HTTP handler such as Marquez's app.fetch. Each attempt gets a fresh Request. */
  requestHandler?: (request: Request) => Response | Promise<Response>;
}

interface RequestSignal {
  signal: AbortSignal;
  dispose(): void;
}

interface PostResponse {
  status: number;
  body: string;
}

const DEFAULT_TIMEOUT_MS = 5_000;
const MAX_TIMEOUT_MS = 2_147_483_647;
const MAX_RETRY_DELAY_MS = 5_000;
const MAX_ERROR_BODY_BYTES = 16_384;
const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);
const DEFAULT_EVENT_ENDPOINT = "/api/v1/lineage";
const DEFAULT_BATCH_ENDPOINT = "/api/v1/lineage/batch";

function requestBody(serialize: () => string, signal?: AbortSignal): string {
  throwIfAborted(signal);
  try {
    return serialize();
  } catch (error) {
    // A custom toJSON can cancel the request while producing the payload.
    throwIfAborted(signal, undefined, error);
    throw error;
  }
}

async function readResponseBody(response: Response, signal: AbortSignal): Promise<string> {
  const limit = response.ok ? Infinity : MAX_ERROR_BODY_BYTES;
  if (!response.body) {
    const text = await response.text();
    return text.length > limit ? text.slice(0, limit) + " [truncated]" : text;
  }
  const reader = response.body.getReader();
  const cancel = (): void => { void reader.cancel(signal.reason).catch(() => undefined); };
  signal.addEventListener("abort", cancel, { once: true });
  const decoder = new TextDecoder();
  let remaining = limit;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      throwIfAborted(signal);
      if (done) return text + decoder.decode();
      const part = value.byteLength <= remaining ? value : value.subarray(0, remaining);
      text += decoder.decode(part, { stream: true });
      remaining -= part.byteLength;
      if (remaining === 0) {
        cancel();
        return text + decoder.decode() + " [truncated]";
      }
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

function endpointUrl(baseUrl: string, endpoint: string): string {
  let base: URL;

  try {
    base = new URL(baseUrl);
  } catch (cause) {
    throw new TypeError(`Invalid OpenLineage base URL: ${baseUrl}`, { cause });
  }

  if (base.protocol !== "http:" && base.protocol !== "https:") {
    throw new TypeError("OpenLineage HTTP URLs must use http or https.");
  }

  base.search = "";
  base.hash = "";
  base.pathname = `${base.pathname.replace(/\/+$/, "")}/`;

  const relativeEndpoint = endpoint.replace(/^\/+/, "");
  if (/^[a-z][a-z\d+.-]*:/i.test(relativeEndpoint)) {
    throw new TypeError("OpenLineage endpoints must be relative paths.");
  }

  const resolved = new URL(relativeEndpoint, base);
  if (resolved.origin !== base.origin) {
    throw new TypeError("OpenLineage endpoints must remain on the base URL origin.");
  }
  return resolved.toString();
}

function requestSignal(parent: AbortSignal | undefined, timeoutMs: number): RequestSignal {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let removeParentListener = (): void => {};

  if (parent) {
    if (parent.aborted) {
      controller.abort(parent.reason);
    } else {
      const abortFromParent = (): void => controller.abort(parent.reason);
      parent.addEventListener("abort", abortFromParent, { once: true });
      removeParentListener = () => parent.removeEventListener("abort", abortFromParent);
    }
  }

  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      controller.abort(new OpenLineageTimeoutError(timeoutMs));
    }, timeoutMs);
  }

  return {
    signal: controller.signal,
    dispose() {
      if (timer !== undefined) clearTimeout(timer);
      removeParentListener();
    },
  };
}

function retryAfterMs(response: Response): number | undefined {
  const value = response.headers?.get("retry-after")?.trim();
  if (!value) return undefined;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
}

async function retryDelay(delay: number, signal: AbortSignal): Promise<void> {
  throwIfAborted(signal);
  if (delay > 0) {
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", finish);
        resolve();
      };
      const timer = setTimeout(finish, delay);
      signal.addEventListener("abort", finish, { once: true });
    });
  }
  throwIfAborted(signal);
}

function isBatchResponse(value: unknown, batchSize: number): value is BatchEmitResponse {
  if (typeof value !== "object" || value === null) return false;
  const response = value as Partial<BatchEmitResponse>;
  const summary = response.summary;

  if (
    (response.status !== "success" && response.status !== "partial_success") ||
    typeof summary !== "object" ||
    summary === null ||
    summary.received !== batchSize ||
    !Number.isInteger(summary.successful) ||
    !Number.isInteger(summary.failed) ||
    summary.successful < 0 ||
    summary.failed < 0
  ) {
    return false;
  }

  if (
    summary.received !== summary.successful + summary.failed ||
    (response.status === "success") !== (summary.failed === 0)
  ) {
    return false;
  }

  const { failed, retriable, non_retriable: nonRetriable } = summary;
  for (const count of [retriable, nonRetriable]) {
    if (count !== undefined && (!Number.isInteger(count) || count < 0 || count > failed)) return false;
  }
  if (retriable !== undefined && nonRetriable !== undefined && retriable + nonRetriable !== failed) {
    return false;
  }

  const failures = response.failed_events;
  if (failures === undefined) return true;
  if (!Array.isArray(failures) || failures.length > failed) return false;

  // Details may be incomplete. Only count explicitly classified failures.
  const indexes = new Set<number>();
  let retryableCount = 0;
  let permanentCount = 0;
  for (const failure of failures) {
    if (typeof failure !== "object" || failure === null || Array.isArray(failure)) return false;
    const { index, reason, retriable: canRetry } = failure;
    if (index !== undefined) {
      if (!Number.isInteger(index) || index < 0 || index >= batchSize || indexes.has(index)) return false;
      indexes.add(index);
    }
    if (reason !== undefined && typeof reason !== "string") return false;
    if (canRetry === true) retryableCount++;
    else if (canRetry === false) permanentCount++;
    else if (canRetry !== undefined) return false;
  }
  // Even one supplied total constrains both categories.
  if (retriable !== undefined) {
    return retryableCount <= retriable && permanentCount <= failed - retriable;
  }
  if (nonRetriable !== undefined) {
    return permanentCount <= nonRetriable && retryableCount <= failed - nonRetriable;
  }
  return true;
}

export class HttpTransport implements EventTransport {
  static {
    capturesOnCall.add(this.prototype.emit).add(this.prototype.emitBatch);
  }

  private readonly eventUrl: string;
  private readonly batchUrl: string;
  private readonly fetcher: typeof globalThis.fetch;
  private readonly headers: Headers;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryDelayMs: number;
  private readonly maxConcurrentRequests: number;
  private activeRequests = 0;
  private readonly waitingRequests = new Set<{ grant(): void }>();

  constructor(options: HttpTransportOptions) {
    this.eventUrl = endpointUrl(options.url, options.endpoint ?? DEFAULT_EVENT_ENDPOINT);
    this.batchUrl = endpointUrl(options.url, options.batchEndpoint ?? DEFAULT_BATCH_ENDPOINT);
    const { requestHandler } = options;
    if (requestHandler !== undefined && typeof requestHandler !== "function") {
      throw new TypeError("requestHandler must be a function.");
    }
    if (requestHandler && options.fetch !== undefined) {
      throw new TypeError("Choose either requestHandler or fetch.");
    }
    this.fetcher = requestHandler
      ? async (url, init) => requestHandler(new Request(url, init))
      : options.fetch ?? globalThis.fetch;
    this.headers = new Headers(options.headers);
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? 2;
    this.retryDelayMs = options.retryDelayMs ?? 100;
    this.maxConcurrentRequests = options.maxConcurrentRequests ?? 16;

    if (typeof this.fetcher !== "function") {
      throw new TypeError("This runtime does not provide fetch; pass a fetch implementation.");
    }
    if (!Number.isFinite(this.timeoutMs) || this.timeoutMs < 0 || this.timeoutMs > MAX_TIMEOUT_MS) {
      throw new RangeError(`timeoutMs must be between 0 and ${MAX_TIMEOUT_MS}.`);
    }
    if (!Number.isInteger(this.maxRetries) || this.maxRetries < 0 || this.maxRetries > 10) {
      throw new RangeError("maxRetries must be an integer between 0 and 10.");
    }
    if (!Number.isFinite(this.retryDelayMs) || this.retryDelayMs < 0 || this.retryDelayMs > MAX_RETRY_DELAY_MS) {
      throw new RangeError(`retryDelayMs must be between 0 and ${MAX_RETRY_DELAY_MS}.`);
    }
    if (!Number.isSafeInteger(this.maxConcurrentRequests) || this.maxConcurrentRequests < 1) {
      throw new RangeError("maxConcurrentRequests must be a positive safe integer.");
    }

    if (options.apiKey && !this.headers.has("authorization")) {
      this.headers.set("authorization", `Bearer ${options.apiKey}`);
    }
  }

  async emit(event: OpenLineageEvent, options?: EmitOptions): Promise<void> {
    const signal = options?.signal;
    const body = requestBody(() => serializeEvent(event), signal);
    await this.post(this.eventUrl, body, signal, false);
  }

  async emitBatch(
    events: readonly OpenLineageEvent[],
    options?: EmitOptions,
  ): Promise<BatchEmitResponse | undefined> {
    const batchSize = events.length;
    if (batchSize === 0) return undefined;

    const signal = options?.signal;
    const body = requestBody(() => serializeBatch(events), signal);
    const response = await this.post(this.batchUrl, body, signal, true);
    if (response.status === 204) return undefined;

    if (!response.body) {
      throw new OpenLineageTransportError(
        `OpenLineage batch endpoint returned an empty response body for HTTP ${response.status}.`,
      );
    }

    let value: unknown;
    try {
      value = JSON.parse(response.body);
    } catch (cause) {
      throw new OpenLineageTransportError("OpenLineage batch endpoint returned invalid JSON.", {
        cause,
      });
    }

    if (!isBatchResponse(value, batchSize)) {
      throw new OpenLineageTransportError("OpenLineage batch endpoint returned an invalid response.");
    }

    return value;
  }

  private async post(
    url: string,
    body: string,
    signal: AbortSignal | undefined,
    batch: boolean,
  ): Promise<PostResponse> {
    const waiting = this.acquireRequest(signal);
    if (waiting) await waiting;
    try {
      return await this.postRequest(url, body, signal, batch);
    } finally {
      const next = this.waitingRequests.values().next().value;
      if (next) next.grant();
      else this.activeRequests -= 1;
    }
  }

  private acquireRequest(signal?: AbortSignal): Promise<void> | undefined {
    throwIfAborted(signal);
    if (this.activeRequests < this.maxConcurrentRequests) {
      this.activeRequests += 1;
      return;
    }

    return new Promise<void>((resolve, reject) => {
      const onAbort = (): void => {
        this.waitingRequests.delete(waiter);
        try {
          throwIfAborted(signal);
        } catch (error) {
          reject(error);
        }
      };
      const waiter = {
        grant: (): void => {
          this.waitingRequests.delete(waiter);
          signal?.removeEventListener("abort", onAbort);
          resolve();
        },
      };
      this.waitingRequests.add(waiter);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  }

  private async postRequest(
    url: string,
    body: string,
    signal: AbortSignal | undefined,
    batch: boolean,
  ): Promise<PostResponse> {
    const headers = new Headers(this.headers);
    if (!headers.has("content-type")) headers.set("content-type", "application/json");

    const request = requestSignal(signal, this.timeoutMs);

    try {
      throwIfAborted(request.signal);
      let response: Response;
      for (let attempt = 0; ; attempt += 1) {
        response = await this.fetcher(url, {
          method: "POST", headers, body, signal: request.signal,
        });
        if (request.signal.aborted) {
          void response.body?.cancel(request.signal.reason).catch(() => undefined);
          throwIfAborted(request.signal);
        }
        if (attempt >= this.maxRetries || !RETRYABLE_STATUSES.has(response.status)) break;
        const requestedDelay = retryAfterMs(response);
        if (requestedDelay !== undefined && requestedDelay > MAX_RETRY_DELAY_MS) break;
        const delay = Math.max(requestedDelay ?? 0, Math.min(MAX_RETRY_DELAY_MS, this.retryDelayMs * 2 ** attempt));
        void response.body?.cancel().catch(() => undefined);
        await retryDelay(delay, request.signal);
      }
      throwIfAborted(request.signal);

      if (response.status === 204 || (response.ok && !batch)) {
        // Release the stream without delaying an already acknowledged delivery.
        void response.body?.cancel().catch(() => undefined);
        return { status: response.status, body: "" };
      }

      let responseBody = "";
      try {
        responseBody = await readResponseBody(response, request.signal);
      } catch (cause) {
        if (request.signal.aborted) throw cause;
        if (response.ok) {
          throw new OpenLineageTransportError("Unable to read the OpenLineage response body.", {
            cause,
          });
        }
      }

      throwIfAborted(request.signal);

      if (!response.ok) {
        throw new OpenLineageHttpError(
          response.status,
          response.statusText,
          responseBody,
        );
      }

      return { status: response.status, body: responseBody };
    } catch (cause) {
      if (request.signal.aborted) {
        if (cause instanceof OpenLineageAbortError || cause instanceof OpenLineageTimeoutError) {
          throw cause;
        }
        const reason = request.signal.reason;
        if (reason instanceof OpenLineageAbortError || reason instanceof OpenLineageTimeoutError) {
          throw reason;
        }
        throw new OpenLineageAbortError(reason, cause);
      }
      if (cause instanceof OpenLineageTransportError) throw cause;
      throw new OpenLineageTransportError("Unable to send an OpenLineage HTTP request.", {
        cause,
      });
    } finally {
      request.dispose();
    }
  }
}
