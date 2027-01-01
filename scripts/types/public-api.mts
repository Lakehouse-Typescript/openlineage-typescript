import { createRunEvent, type EventFactoryInput, type RunEvent } from "openlineage";

const input: EventFactoryInput<RunEvent<"START">> = {
  eventType: "START",
  run: { runId: "123e4567-e89b-42d3-a456-426614174000" },
  job: { namespace: "demo", name: "ingest" },
  producer: "https://example.com",
};
export const started: RunEvent<"START"> = createRunEvent(input);
export const completed: RunEvent<"COMPLETE"> = createRunEvent({ ...input, eventType: "COMPLETE" });
// @ts-expect-error A completed run has a different event type.
export const invalid: RunEvent<"FAIL"> = completed;
