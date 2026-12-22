import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDatasetEvent,
  createJobEvent,
  createRunEvent,
  createRunId,
  withFacetMetadata,
  withStandardFacetMetadata,
} from "../dist/builders.js";
import { DATASET_EVENT_SCHEMA_URL, JOB_EVENT_SCHEMA_URL, RUN_EVENT_SCHEMA_URL } from "../dist/builders.js";

function replaceCrypto(value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    enumerable: descriptor?.enumerable ?? true,
    writable: true,
    value,
  });
  return () => {
    if (descriptor) Object.defineProperty(globalThis, "crypto", descriptor);
    else delete globalThis.crypto;
  };
}

test("createRunId uses Web Crypto randomUUID when available", () => {
  const expected = "00000000-0000-4000-8000-000000000002";
  const restore = replaceCrypto({ randomUUID: () => expected });
  try {
    assert.equal(createRunId(), expected);
  } finally {
    restore();
  }
});

test("createRunId builds a version 4 UUID from Web Crypto bytes", () => {
  const restore = replaceCrypto({
    getRandomValues(bytes) {
      bytes.fill(0xff);
      return bytes;
    },
  });
  try {
    assert.equal(createRunId(), "ffffffff-ffff-4fff-bfff-ffffffffffff");
  } finally {
    restore();
  }
});

test("createRunId reports runtimes without Web Crypto", () => {
  const restore = replaceCrypto(undefined);
  try {
    assert.throws(() => createRunId(), /Web Crypto API is required/);
  } finally {
    restore();
  }
});

test("event factories apply event timestamps and versioned schema URLs", () => {
  const run = createRunEvent({
    eventType: "START",
    producer: "https://example.com/producer",
    run: { runId: "00000000-0000-4000-8000-000000000001" },
    job: { namespace: "example", name: "job" },
  });
  assert.equal(run.schemaURL, RUN_EVENT_SCHEMA_URL);
  assert.ok(Number.isFinite(Date.parse(run.eventTime)));

  const date = new Date("2026-02-03T04:05:06.000Z");
  const job = createJobEvent({
    producer: "https://example.com/producer",
    job: { namespace: "example", name: "job" },
    eventTime: date,
    schemaURL: "https://example.com/custom-job-schema",
  });
  assert.equal(job.eventTime, date.toISOString());
  assert.equal(job.schemaURL, "https://example.com/custom-job-schema");
  const jobDefault = createJobEvent({
    producer: "https://example.com/producer",
    job: { namespace: "example", name: "job" },
  });
  assert.equal(jobDefault.schemaURL, JOB_EVENT_SCHEMA_URL);

  const dataset = createDatasetEvent({
    producer: "https://example.com/producer",
    dataset: { namespace: "example", name: "dataset" },
    eventTime: "2026-01-01T00:00:00.000Z",
  });
  assert.equal(dataset.eventTime, "2026-01-01T00:00:00.000Z");
  assert.equal(dataset.schemaURL, DATASET_EVENT_SCHEMA_URL);
});

test("event factories reject invalid Date timestamps", () => {
  assert.throws(
    () =>
      createRunEvent({
        eventType: "START",
        producer: "producer",
        run: { runId: "run-id" },
        job: { namespace: "example", name: "job" },
        eventTime: new Date(Number.NaN),
      }),
    RangeError,
  );
});

test("withFacetMetadata returns a new object and assigns metadata", () => {
  const source = { _producer: "old", _schemaURL: "old-schema", custom: true };
  const result = withFacetMetadata(source, "new-producer", "new-schema");
  assert.notEqual(result, source);
  assert.deepEqual(result, {
    _producer: "new-producer",
    _schemaURL: "new-schema",
    custom: true,
  });
  assert.equal(source._producer, "old");
});

test("withStandardFacetMetadata chooses the registered schema URL", () => {
  const facet = withStandardFacetMetadata(
    "dataset",
    "schema",
    { fields: [{ name: "id", type: "BIGINT" }] },
    "https://example.com/producer",
  );
  assert.equal(facet._producer, "https://example.com/producer");
  assert.match(facet._schemaURL, /SchemaDatasetFacet\.json#\/\$defs\/SchemaDatasetFacet$/);
  assert.deepEqual(facet.fields, [{ name: "id", type: "BIGINT" }]);
});

test("withStandardFacetMetadata rejects unknown entities and keys", () => {
  assert.throws(
    () => withStandardFacetMetadata("unknown", "schema", {}, "producer"),
    { name: "RangeError", message: "Unknown standard unknown facet: schema" },
  );
  assert.throws(
    () => withStandardFacetMetadata("dataset", "unknown", {}, "producer"),
    { name: "RangeError", message: "Unknown standard dataset facet: unknown" },
  );
});

test("withStandardFacetMetadata protects against a missing registered URL", () => {
  const original = Object.hasOwn;
  Object.hasOwn = () => true;
  try {
    assert.throws(
      () => withStandardFacetMetadata("run", "unregistered", {}, "producer"),
      { name: "RangeError", message: "Unknown standard run facet: unregistered" },
    );
  } finally {
    Object.hasOwn = original;
  }
});
