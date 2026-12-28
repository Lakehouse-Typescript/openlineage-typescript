import { OpenLineageTransportError } from "./transport.js";
import type { OpenLineageEvent } from "./types.js";
import { assertValidOpenLineageEvent } from "./validation.js";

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

export function serializeBatch(events: readonly OpenLineageEvent[]): string {
  const size = events.length;
  const body = stringify(events);
  const payload: unknown = JSON.parse(body);
  if (!Array.isArray(payload) || payload.length !== size) {
    throw new OpenLineageTransportError("Invalid OpenLineage batch.");
  }
  for (const event of payload) assertValidOpenLineageEvent(event);
  return body;
}
