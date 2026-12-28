import type { OpenLineageEvent } from "./types.js";
import { capturesOnCall, serializeEvent } from "./serialize-event.js";
import {
  OpenLineageAggregateDeliveryError,
  OpenLineageDeliveryError,
  OpenLineageDeliveryTimeoutError,
  OpenLineageTimeoutError,
  throwIfAborted,
  type EmitOptions,
  type EventTransport,
} from "./transport.js";

export interface CompositeTransportOptions {
  continueOnFailure?: boolean;
}

export class CompositeTransport implements EventTransport {
  static {
    capturesOnCall.add(this.prototype.emit);
  }

  private readonly transports: readonly EventTransport[];
  private readonly continueOnFailure: boolean;

  constructor(transports: readonly EventTransport[], options: CompositeTransportOptions = {}) {
    if (transports.length === 0) {
      throw new RangeError("CompositeTransport requires at least one transport.");
    }
    if (transports.some((transport) => typeof transport?.emit !== "function")) {
      throw new TypeError("Every composite transport must provide an emit method.");
    }

    this.transports = [...transports];
    this.continueOnFailure = options.continueOnFailure ?? false;
  }

  async emit(event: OpenLineageEvent, options?: EmitOptions): Promise<void> {
    const completedIndexes: number[] = [];
    const failedIndexes: number[] = [];
    const failures: Array<{ index: number; error: unknown }> = [];
    const progress = {
      unit: "transport" as const,
      total: this.transports.length,
      completedIndexes,
      failedIndexes,
    };
    throwIfAborted(options?.signal, progress);
    const payload = serializeEvent(event);

    for (let index = 0; index < this.transports.length; index += 1) {
      throwIfAborted(options?.signal, progress);
      try {
        // Each destination may enrich its own copy of the validated event.
        await this.transports[index]!.emit(JSON.parse(payload), options);
      } catch (error) {
        const failedProgress = { ...progress, failedIndexes: [...failedIndexes, index] };
        if (options?.signal?.aborted) throwIfAborted(options.signal, failedProgress, error);
        if (!this.continueOnFailure) {
          if (error instanceof OpenLineageTimeoutError) {
            throw new OpenLineageDeliveryTimeoutError(error.timeoutMs, failedProgress, error);
          }
          throw new OpenLineageDeliveryError(
            `OpenLineage transport ${index + 1} of ${this.transports.length} failed.`,
            failedProgress,
            error,
          );
        }
        failures.push({ index, error });
        failedIndexes.push(index);
        continue;
      }
      completedIndexes.push(index);
    }

    if (failures.length > 0) {
      throw new OpenLineageAggregateDeliveryError(
        failures.map(({ error }) => error),
        `${failures.length} OpenLineage transport(s) failed.`,
        progress,
      );
    }
  }

  /** Calls `close()` at the end of an `await using` scope. */
  [Symbol.asyncDispose](): Promise<void> {
    return this.close();
  }

  async close(): Promise<void> {
    const results = await Promise.allSettled(
      this.transports.map(async (transport) => await transport.close?.()),
    );
    const failures = results
      .filter((result): result is PromiseRejectedResult => result.status === "rejected")
      .map((result) => result.reason);

    if (failures.length > 0) {
      throw new AggregateError(failures, `${failures.length} OpenLineage transport(s) failed to close.`);
    }
  }
}
