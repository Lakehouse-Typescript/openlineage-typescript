import type { OpenLineageEvent } from "./types.js";
import { OpenLineageTransportError } from './error-definitions.js';


export interface EmitOptions {
  /** Cancels in-flight work; transports should forward it to I/O and check between batch items. */
  signal?: AbortSignal;
}

export interface BatchEmitResponse {
  status: "success" | "partial_success";
  summary: {
    received: number;
    successful: number;
    failed: number;
    retriable?: number;
    non_retriable?: number;
  };
  failed_events?: Array<{
    index?: number;
    reason?: string;
    retriable?: boolean;
  }>;
}

export interface EventTransport {
  emit(event: OpenLineageEvent, options?: EmitOptions): Promise<void>;
  emitBatch?(
    events: readonly OpenLineageEvent[],
    options?: EmitOptions,
  ): Promise<BatchEmitResponse | void>;
  close?(): Promise<void>;
}

export { OpenLineageTransportError } from './error-definitions.js';

export interface DeliveryProgress {
  readonly unit: "event" | "transport";
  readonly total: number;
  readonly completedIndexes: readonly number[];
  readonly failedIndexes: readonly number[];
}

function snapshotDeliveryProgress(progress: DeliveryProgress): DeliveryProgress {
  return Object.freeze({
    unit: progress.unit,
    total: progress.total,
    completedIndexes: Object.freeze([...progress.completedIndexes]),
    failedIndexes: Object.freeze([...progress.failedIndexes]),
  });
}

export class OpenLineageDeliveryError extends OpenLineageTransportError {
  readonly progress: DeliveryProgress;

  constructor(message: string, progress: DeliveryProgress, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "OpenLineageDeliveryError";
    this.progress = snapshotDeliveryProgress(progress);
  }
}

export class OpenLineageAggregateDeliveryError extends AggregateError {
  readonly progress: DeliveryProgress;

  constructor(errors: readonly unknown[], message: string, progress: DeliveryProgress) {
    super([...errors], message);
    this.name = "OpenLineageAggregateDeliveryError";
    this.progress = snapshotDeliveryProgress(progress);
  }
}

export class OpenLineageAbortError extends OpenLineageTransportError {
  constructor(reason?: unknown, cause: unknown = reason) {
    const message =
      reason instanceof Error
        ? reason.message
        : typeof reason === "string"
          ? reason
          : "OpenLineage operation was aborted.";
    super(message, cause === undefined ? undefined : { cause });
    this.name = "OpenLineageAbortError";
  }
}

export class OpenLineageDeliveryAbortError extends OpenLineageAbortError {
  readonly progress: DeliveryProgress;

  constructor(reason: unknown, progress: DeliveryProgress, cause: unknown = reason) {
    super(reason, cause);
    this.name = "OpenLineageDeliveryAbortError";
    this.progress = snapshotDeliveryProgress(progress);
  }
}

export class OpenLineageTimeoutError extends OpenLineageTransportError {
  readonly timeoutMs: number;

  constructor(timeoutMs: number, options?: ErrorOptions) {
    super(`OpenLineage request timed out after ${timeoutMs} ms.`, options);
    this.name = "OpenLineageTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

export class OpenLineageDeliveryTimeoutError extends OpenLineageTimeoutError {
  readonly progress: DeliveryProgress;

  constructor(timeoutMs: number, progress: DeliveryProgress, cause?: unknown) {
    super(timeoutMs, cause === undefined ? undefined : { cause });
    this.name = "OpenLineageDeliveryTimeoutError";
    this.progress = snapshotDeliveryProgress(progress);
  }
}

export function throwIfAborted(
  signal?: AbortSignal,
  progress?: DeliveryProgress,
  cause?: unknown,
): void {
  if (!signal?.aborted) return;

  const reason = signal.reason;
  if (reason instanceof OpenLineageTimeoutError) {
    if (progress) {
      throw new OpenLineageDeliveryTimeoutError(
        reason.timeoutMs,
        progress,
        cause === undefined ? reason : cause,
      );
    }
    if (cause !== undefined && cause !== reason) {
      throw new OpenLineageTimeoutError(reason.timeoutMs, { cause });
    }
    throw reason;
  }
  if (reason instanceof OpenLineageAbortError) {
    if (progress) {
      throw new OpenLineageDeliveryAbortError(
        reason,
        progress,
        cause === undefined ? reason : cause,
      );
    }
    if (cause !== undefined && cause !== reason) throw new OpenLineageAbortError(reason, cause);
    throw reason;
  }
  if (progress) {
    throw new OpenLineageDeliveryAbortError(
      reason,
      progress,
      cause === undefined ? reason : cause,
    );
  }
  throw new OpenLineageAbortError(reason, cause === undefined ? reason : cause);
}

export class OpenLineageHttpError extends OpenLineageTransportError {
  readonly status: number;
  readonly responseBody: string;

  constructor(status: number, statusText: string, responseBody: string) {
    const detail = responseBody ? `: ${responseBody}` : "";
    super(`OpenLineage endpoint returned HTTP ${status} ${statusText}${detail}`);
    this.name = "OpenLineageHttpError";
    this.status = status;
    this.responseBody = responseBody;
  }
}

/** Match OpenLineageHttpError and optionally narrow its status. */
export function isOpenLineageHttpError<
  Value extends OpenLineageHttpError['status'],
>(
  error: unknown, status: Value, ...others: Value[]
): error is OpenLineageHttpError & { readonly status: Value };
export function isOpenLineageHttpError(
  error: unknown, ...statuses: OpenLineageHttpError['status'][]
): error is OpenLineageHttpError;
export function isOpenLineageHttpError(
  error: unknown, ...statuses: OpenLineageHttpError['status'][]
): error is OpenLineageHttpError {
  return error instanceof OpenLineageHttpError &&
    (statuses.length === 0 || statuses.includes(error.status));
}
