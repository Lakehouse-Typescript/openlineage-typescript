import type { OpenLineageEvent } from "./types.js";
import { assertValidOpenLineageEvent } from './validation.js';
import {
  OpenLineageDeliveryError,
  OpenLineageDeliveryTimeoutError,
  OpenLineageTimeoutError,
  OpenLineageTransportError,
  throwIfAborted,
  type EmitOptions,
  type EventTransport,
} from "./transport.js";

export type ConsoleWriter =
  | ((line: string, options?: EmitOptions) => void)
  | ((line: string, options?: EmitOptions) => PromiseLike<unknown>);

export class ConsoleTransport implements EventTransport {
  private readonly write: ConsoleWriter;

  constructor(write: ConsoleWriter = (line) => console.info(line)) {
    if (typeof write !== "function") {
      throw new TypeError("ConsoleTransport requires a writer function.");
    }
    this.write = write;
  }

  async emit(event: OpenLineageEvent, options?: EmitOptions): Promise<void> {
    throwIfAborted(options?.signal);
    let line: string | undefined;
    try {
      line = JSON.stringify(event);
    } catch (cause) {
      throw new OpenLineageTransportError("Unable to serialize an OpenLineage event.", { cause });
    }
    if (line === undefined) {
      throw new OpenLineageTransportError("OpenLineage payload could not be serialized to JSON.");
    }
    assertValidOpenLineageEvent(JSON.parse(line) as unknown);
    await this.write(line, options);
  }

  async emitBatch(events: readonly OpenLineageEvent[], options?: EmitOptions): Promise<void> {
    const completedIndexes: number[] = [];

    for (let index = 0; index < events.length; index += 1) {
      const progress = {
        unit: "event" as const,
        total: events.length,
        completedIndexes,
        failedIndexes: [],
      };
      throwIfAborted(options?.signal, progress);

      try {
        await this.emit(events[index]!, options);
      } catch (error) {
        const failedProgress = { ...progress, failedIndexes: [index] };
        if (options?.signal?.aborted) throwIfAborted(options.signal, failedProgress, error);
        if (error instanceof OpenLineageTimeoutError) {
          throw new OpenLineageDeliveryTimeoutError(error.timeoutMs, failedProgress, error);
        }
        throw new OpenLineageDeliveryError(
          `Console batch failed at event ${index + 1} of ${events.length}.`,
          failedProgress,
          error,
        );
      }

      completedIndexes.push(index);
    }
  }
}
