import type { OpenLineageEvent } from "./types.js";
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
  /** Fetch implementation; defaults to `globalThis.fetch`. */
  fetch?: typeof globalThis.fetch;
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
const DEFAULT_EVENT_ENDPOINT = "/api/v1/lineage";
const DEFAULT_BATCH_ENDPOINT = "/api/v1/lineage/batch";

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

function isBatchResponse(value: unknown): value is BatchEmitResponse {
  if (typeof value !== "object" || value === null) return false;
  const response = value as Partial<BatchEmitResponse>;
  const summary = response.summary;

  if (
    (response.status !== "success" && response.status !== "partial_success") ||
    typeof summary !== "object" ||
    summary === null ||
    !Number.isInteger(summary.received) ||
    !Number.isInteger(summary.successful) ||
    !Number.isInteger(summary.failed) ||
    summary.received < 0 ||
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

  if (
    (summary.retriable !== undefined && !Number.isInteger(summary.retriable)) ||
    (summary.non_retriable !== undefined && !Number.isInteger(summary.non_retriable)) ||
    (summary.retriable !== undefined && summary.retriable < 0) ||
    (summary.non_retriable !== undefined && summary.non_retriable < 0)
  ) {
    return false;
  }

  return (
    response.failed_events === undefined ||
    (Array.isArray(response.failed_events) &&
      response.failed_events.every(
        (failure) =>
          typeof failure === "object" &&
          failure !== null &&
          !Array.isArray(failure) &&
          (failure.index === undefined ||
            (Number.isInteger(failure.index) && failure.index >= 0)) &&
          (failure.reason === undefined || typeof failure.reason === "string") &&
          (failure.retriable === undefined || typeof failure.retriable === "boolean"),
      ))
  );
}

export class HttpTransport implements EventTransport {
  private readonly eventUrl: string;
  private readonly batchUrl: string;
  private readonly fetcher: typeof globalThis.fetch;
  private readonly headers: Headers;
  private readonly timeoutMs: number;

  constructor(options: HttpTransportOptions) {
    this.eventUrl = endpointUrl(options.url, options.endpoint ?? DEFAULT_EVENT_ENDPOINT);
    this.batchUrl = endpointUrl(options.url, options.batchEndpoint ?? DEFAULT_BATCH_ENDPOINT);
    this.fetcher = options.fetch ?? globalThis.fetch;
    this.headers = new Headers(options.headers);
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    if (typeof this.fetcher !== "function") {
      throw new TypeError("This runtime does not provide fetch; pass a fetch implementation.");
    }
    if (!Number.isFinite(this.timeoutMs) || this.timeoutMs < 0 || this.timeoutMs > MAX_TIMEOUT_MS) {
      throw new RangeError(`timeoutMs must be between 0 and ${MAX_TIMEOUT_MS}.`);
    }

    if (options.apiKey && !this.headers.has("authorization")) {
      this.headers.set("authorization", `Bearer ${options.apiKey}`);
    }
  }

  async emit(event: OpenLineageEvent, options?: EmitOptions): Promise<void> {
    await this.post(this.eventUrl, event, options, false);
  }

  async emitBatch(
    events: readonly OpenLineageEvent[],
    options?: EmitOptions,
  ): Promise<BatchEmitResponse | undefined> {
    if (events.length === 0) return undefined;

    const response = await this.post(this.batchUrl, events, options, true);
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

    if (!isBatchResponse(value)) {
      throw new OpenLineageTransportError("OpenLineage batch endpoint returned an invalid response.");
    }

    return value;
  }

  private async post(
    url: string,
    body: OpenLineageEvent | readonly OpenLineageEvent[],
    options?: EmitOptions,
    readSuccessfulBody = false,
  ): Promise<PostResponse> {
    const headers = new Headers(this.headers);
    if (!headers.has("content-type")) headers.set("content-type", "application/json");

    const request = requestSignal(options?.signal, this.timeoutMs);

    try {
      throwIfAborted(request.signal);
      let serializedBody: string | undefined;
      try {
        serializedBody = JSON.stringify(body);
      } catch (cause) {
        throw new OpenLineageTransportError("Unable to serialize an OpenLineage payload to JSON.", {
          cause,
        });
      }
      throwIfAborted(request.signal);
      if (serializedBody === undefined) {
        throw new OpenLineageTransportError("OpenLineage payload could not be serialized to JSON.");
      }
      const response = await this.fetcher(url, {
        method: "POST",
        headers,
        body: serializedBody,
        signal: request.signal,
      });
      throwIfAborted(request.signal);

      if (response.status === 204 || (response.ok && !readSuccessfulBody)) {
        throwIfAborted(request.signal);
        return { status: response.status, body: "" };
      }

      let responseBody = "";
      try {
        responseBody = await response.text();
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
