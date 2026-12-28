import type { OpenLineageEvent } from "./types.js";
import { capturesOnCall, snapshotBatch, snapshotEvent } from "./serialize-event.js";
import { assertValidOpenLineageEvent } from './validation.js';
import {
  OpenLineageAbortError,
  OpenLineageAggregateDeliveryError,
  OpenLineageDeliveryError,
  OpenLineageDeliveryTimeoutError,
  OpenLineageTimeoutError,
  throwIfAborted,
  type BatchEmitResponse,
  type EmitOptions,
  type EventTransport,
} from "./transport.js";

export interface OpenLineageClientOptions {
  transport: EventTransport;
}

export class OpenLineageClient {
  private readonly transport: EventTransport;

  constructor(options: OpenLineageClientOptions) {
    if (!options?.transport || typeof options.transport.emit !== "function") {
      throw new TypeError("OpenLineageClient requires a transport with an emit method.");
    }
    this.transport = options.transport;
  }

  async emit(event: OpenLineageEvent, options?: EmitOptions): Promise<void> {
    throwIfAborted(options?.signal);
    assertValidOpenLineageEvent(event);
    try {
      const emit = this.transport.emit;
      const payload = capturesOnCall.has(emit) ? event : snapshotEvent(event);
      throwIfAborted(options?.signal);
      await emit.call(this.transport, payload, options);
    } catch (error) {
      if (options?.signal?.aborted) {
        if (error instanceof OpenLineageAbortError || error instanceof OpenLineageTimeoutError) {
          throw error;
        }
        const progress =
          error instanceof OpenLineageDeliveryError || error instanceof OpenLineageAggregateDeliveryError
            ? error.progress
            : undefined;
        throwIfAborted(options.signal, progress, error);
      }
      throw error;
    }
  }

  async emitBatch(
    events: readonly OpenLineageEvent[],
    options?: EmitOptions,
  ): Promise<BatchEmitResponse | undefined> {
    if (events.length === 0) return undefined;
    throwIfAborted(options?.signal);
    for (const event of events) assertValidOpenLineageEvent(event);

    const emitBatch = this.transport.emitBatch;
    if (emitBatch) {
      let response: BatchEmitResponse | void;
      try {
        const payload = capturesOnCall.has(emitBatch) ? events : snapshotBatch(events);
        throwIfAborted(options?.signal);
        response = await emitBatch.call(this.transport, payload, options);
      } catch (error) {
        if (options?.signal?.aborted) {
          if (error instanceof OpenLineageAbortError || error instanceof OpenLineageTimeoutError) {
            throw error;
          }
          const progress =
            error instanceof OpenLineageDeliveryError || error instanceof OpenLineageAggregateDeliveryError
              ? error.progress
              : undefined;
          throwIfAborted(options.signal, progress, error);
        }
        throw error;
      }
      return response ?? undefined;
    }

    // The caller can reuse the batch while an earlier event is in flight.
    events = [...events].map(snapshotEvent);
    const completedIndexes: number[] = [];
    for (let index = 0; index < events.length; index += 1) {
      throwIfAborted(options?.signal, {
        unit: "event",
        total: events.length,
        completedIndexes,
        failedIndexes: [],
      });
      try {
        await this.transport.emit(events[index]!, options);
      } catch (error) {
        const progress = {
          unit: "event" as const,
          total: events.length,
          completedIndexes,
          failedIndexes: [index],
        };
        if (options?.signal?.aborted) throwIfAborted(options.signal, progress, error);
        if (error instanceof OpenLineageTimeoutError) {
          throw new OpenLineageDeliveryTimeoutError(error.timeoutMs, progress, error);
        }
        throw new OpenLineageDeliveryError(
          `OpenLineage batch fallback failed at event ${index + 1} of ${events.length}.`,
          progress,
          error,
        );
      }
      completedIndexes.push(index);
    }
    return undefined;
  }

  /** Calls `close()` at the end of an `await using` scope. */
  [Symbol.asyncDispose](): Promise<void> {
    return this.close();
  }

  async close(): Promise<void> {
    await this.transport.close?.();
  }
}
