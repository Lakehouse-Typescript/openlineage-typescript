import { OpenLineageTransportError } from "./transport.js";
import type { OpenLineageEvent } from "./types.js";
import { assertValidOpenLineageEvent } from "./validation.js";

// Built-in methods serialize before yielding. Track the method itself so an
// override or a wrapper gets the same isolation as any custom transport.
export const capturesOnCall = new WeakSet<object>();

function stringify(payload: OpenLineageEvent | readonly OpenLineageEvent[]): string {
  let line: string | undefined;
  try {
    line = JSON.stringify(payload);
  } catch (cause) {
    throw new OpenLineageTransportError("Unable to serialize an OpenLineage payload to JSON.", { cause });
  }
  if (line === undefined) {
    throw new OpenLineageTransportError("OpenLineage payload could not be serialized to JSON.");
  }
  return line;
}

// Validate the actual wire representation, including custom toJSON results.
function parseEvent(line: string): OpenLineageEvent {
  const event: unknown = JSON.parse(line);
  assertValidOpenLineageEvent(event);
  return event;
}

export function serializeEvent(event: OpenLineageEvent): string {
  const line = stringify(event);
  parseEvent(line);
  return line;
}

export function snapshotEvent(event: OpenLineageEvent): OpenLineageEvent {
  return parseEvent(stringify(event));
}

function encodeBatch(events: readonly OpenLineageEvent[]) {
  const size = events.length;
  const body = stringify(events);
  const payload: unknown = JSON.parse(body);
  if (!Array.isArray(payload) || payload.length !== size) {
    throw new OpenLineageTransportError("Invalid OpenLineage batch.");
  }
  for (const event of payload) assertValidOpenLineageEvent(event);
  return { body, payload: payload as OpenLineageEvent[] };
}

export function serializeBatch(events: readonly OpenLineageEvent[]): string {
  return encodeBatch(events).body;
}

export function snapshotBatch(events: readonly OpenLineageEvent[]): OpenLineageEvent[] {
  return encodeBatch(events).payload;
}
