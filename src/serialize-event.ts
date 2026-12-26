import { OpenLineageTransportError } from "./transport.js";
import type { OpenLineageEvent } from "./types.js";
import { assertValidOpenLineageEvent } from "./validation.js";

// Validate the actual wire representation, including custom toJSON results.
export function serializeEvent(event: OpenLineageEvent): string {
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
  return line;
}
