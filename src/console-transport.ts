import type { OpenLineageEvent } from "./types.js";
import { capturesOnCall, serializeEvent } from "./serialize-event.js";
import {
  OpenLineageDeliveryError,
  OpenLineageDeliveryTimeoutError,
  OpenLineageTimeoutError,
  throwIfAborted,
  type EmitOptions,
  type EventTransport,
} from "./transport.js";

export type ConsoleWriter =
  | ((line: string, options?: EmitOptions) => void)
  | ((line: string, options?: EmitOptions) => PromiseLike<unknown>);

export class ConsoleTransport implements EventTransport {
  static {
    capturesOnCall.add(this.prototype.emit).add(this.prototype.emitBatch);
  }

  private readonly write: ConsoleWriter;

  constructor(write: ConsoleWriter = (line) => console.info(line)) {
    if (typeof write !== "function") {
      throw new TypeError("ConsoleTransport requires a writer function.");
    }
    this.write = write;
  }

  async emit(event: OpenLineageEvent, options?: EmitOptions): Promise<void> {
    throwIfAborted(options?.signal);
    const line = serializeEvent(event);
    await this.write(line, options);
  }

  async emitBatch(events: readonly OpenLineageEvent[], options?: EmitOptions): Promise<void> {
    const total = events.length;
    const completedIndexes: number[] = [];
    const progress = { unit: "event" as const, total, completedIndexes, failedIndexes: [] };
    const lines = [...events].map((event, index) => {
      throwIfAborted(options?.signal, progress);
      try {
        return serializeEvent(event);
      } catch (error) {
        throw new OpenLineageDeliveryError(
          `Console batch failed at event ${index + 1} of ${total}.`,
          { ...progress, failedIndexes: [index] },
          error,
        );
      }
    });

    for (let index = 0; index < lines.length; index += 1) {
      throwIfAborted(options?.signal, progress);

      try {
        await this.write(lines[index]!, options);
      } catch (error) {
        const failedProgress = { ...progress, failedIndexes: [index] };
        if (options?.signal?.aborted) throwIfAborted(options.signal, failedProgress, error);
        if (error instanceof OpenLineageTimeoutError) {
          throw new OpenLineageDeliveryTimeoutError(error.timeoutMs, failedProgress, error);
        }
        throw new OpenLineageDeliveryError(
          `Console batch failed at event ${index + 1} of ${total}.`,
          failedProgress,
          error,
        );
      }

      completedIndexes.push(index);
    }
  }
}
