# OpenLineage event delivery and metadata

[Project overview](README.md) · [Quick start](README.md#quick-start) · [Features](FEATURES.md)

[TypeScript setup](#typescript-setup) · [Send job and dataset metadata](#send-job-and-dataset-metadata) · [Send a batch](#send-a-batch) · [Save events for delivery after a restart](#save-events-for-delivery-after-a-restart) · [Timeouts and cancellation](#timeouts-and-cancellation) · [Standard and custom facets](#standard-and-custom-facets)

The examples reuse `client`, `runId` and `start` from the [run event](README.md#create-and-send-a-run-event).

## TypeScript setup

The package publishes declarations through its export map. For Node.js projects, use Node's ESM-aware resolution:

```json
{
  "compilerOptions": {
    "module": "NodeNext",
    "moduleResolution": "NodeNext"
  }
}
```

Bundler-based projects can use `moduleResolution: "Bundler"` with `module: "ESNext"`.

## Send job and dataset metadata

Use `createJobEvent` and `createDatasetEvent` to send metadata about a job or dataset:

```ts
import { createDatasetEvent, createJobEvent } from "openlineage";

const jobMetadata = createJobEvent({
  producer: "https://github.com/example/warehouse-jobs",
  job: { namespace: "warehouse", name: "daily-orders" },
});

const datasetMetadata = createDatasetEvent({
  producer: "https://github.com/example/warehouse-jobs",
  dataset: { namespace: "warehouse", name: "analytics.daily_orders" },
});

await client.emit(jobMetadata);
await client.emit(datasetMetadata);
```

All event factories supply the current timestamp and the matching versioned schema URL; pass `eventTime` or `schemaURL` when you need explicit values.

Factories and delivery validate events against the included OpenLineage 2.0.2
schema. Invalid events raise `OpenLineageValidationError` with field paths in
`issues`. Use `assertValidOpenLineageEvent` to validate external data directly.
HTTP and fragmentless references to a bundled facet document use the same
local validator as the canonical URL. Custom facets are checked for the
metadata required by the core schema.
Job and dataset namespaces must contain a non-whitespace character.

## Send a batch

To send both events together, replace `await client.emit(start)` in
`lineage.mts` with the block below. The two events share a run ID so a
lineage server can match the finish to the start. Generate a fresh ID on
the next execution of the job.

```ts
const complete = createRunEvent({
  eventType: "COMPLETE",
  producer: "https://github.com/example/warehouse-jobs",
  run: { runId },
  job: { namespace: "warehouse", name: "daily-orders" },
});

const result = await client.emitBatch([start, complete]);

if (result?.status === "partial_success") {
  console.info("Lineage batch processing details", result.failed_events);
}
```

The HTTP transport posts batches to `/api/v1/lineage/batch`. Other transports can implement `emitBatch` or use the client's ordered single-event fallback.

The client captures events when you call `emit` or `emitBatch`. You can reuse
the event objects and batch array immediately. Custom transports receive a
validated JSON snapshot and the original cancellation signal.
`ConsoleTransport` validates all lines before the first write.
`CompositeTransport` captures the event once and gives each destination
its own copy. A destination can enrich its copy independently.

HTTP 204 returns `undefined`. For a detailed response, `summary.received`
must match the number of events sent. The server can report a subset of failure details.
Each reported index must be unique, zero-based and within the batch. Contradictory
counts or invalid indexes raise `OpenLineageTransportError`. Check what the
server stored before retrying, since some events may already have arrived.

When ordered batch delivery stops on an error, `OpenLineageDeliveryError.progress` reports zero-based event indexes that completed and the event that failed. This applies to the client's single-event fallback and `ConsoleTransport` batches. `CompositeTransport` reports the same delivery progress for destination indexes; with `{ continueOnFailure: true }`, it throws `OpenLineageAggregateDeliveryError`, which extends `AggregateError`.

## Import dbt runs

After `dbt build`, read the two artifacts from the same invocation. This
Node.js example sends their lineage to a local Marquez server. Set the job
namespace to identify your project and the dataset namespace to identify
the warehouse shared by its readers and writers.

```ts
import { readFile } from "node:fs/promises";
import { HttpTransport, OpenLineageClient } from "openlineage";
import { createDbtRunEvents } from "openlineage/dbt";

const manifest = JSON.parse(await readFile("target/manifest.json", "utf8"));
const results = JSON.parse(await readFile("target/run_results.json", "utf8"));
const events = createDbtRunEvents(manifest, results, {
  producer: "https://example.org/jobs",
  jobNamespace: "dbt/shop",
  datasetNamespace: "duckdb://shop",
});
const client = new OpenLineageClient({
  transport: new HttpTransport({ url: "http://localhost:5000" }),
});
if (events.length) await client.emitBatch(events);
```

The converter checks the shared `metadata.invocation_id` and reads the
executed models, seeds and snapshots from `run`, `seed`, `snapshot`, `build`
and their retries. Each job uses its dbt unique ID, such as `model.shop.total`.
A model with the alias `order_totals` in `warehouse.main` publishes
`warehouse.main.order_totals`. Inputs follow source identifiers and model
aliases through ephemeral models, including dependencies outside a selected run.

Each execution produces a `START` and a `COMPLETE` or `FAIL` in result order.
Only successful executions publish outputs. Compilation, tests, skipped nodes
and no-op results contribute zero events. The converter uses node timings
when available and falls back to invocation timestamps. Replaying the same
artifacts with the same job namespace preserves each run ID.

Run tags record the dbt invocation ID and command. Set `includeSql: true`
to attach compiled SQL when the query text is suitable for the collector.

## Save events for delivery after a restart

On Node.js 22.15 or newer, use `openlineage/sqlite` to save events in the
same SQLite transaction as a job result. Each destination has its own queue.
A catalog outage can leave work pending while the audit log keeps up.

This example reuses `start`, `complete` and `runId` from above.

```ts
import { DatabaseSync } from "node:sqlite";
import { HttpTransport } from "openlineage";
import { SqliteOutbox } from "openlineage/sqlite";

const db = new DatabaseSync("jobs.db");
const outbox = new SqliteOutbox(db);
db.exec("CREATE TABLE IF NOT EXISTS jobs (run TEXT PRIMARY KEY, rows INTEGER)");
db.exec("BEGIN");
try {
  db.prepare("INSERT INTO jobs VALUES (?, ?)").run(runId, 42);
  outbox.enqueue([start, complete], ["catalog", "audit"]);
  db.exec("COMMIT");
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
}

const catalog = new HttpTransport({ url: "http://localhost:5000" });
try {
  const results = await Promise.allSettled([
    outbox.flush("catalog", catalog),
    outbox.flush("audit", new ConsoleTransport()),
  ]);
  for (const result of results) {
    if (result.status === "rejected") console.error(result.reason);
  }
  console.log("Pending deliveries", outbox.pending());
} finally {
  db.close();
}
```

On restart, reopen the same file and call `flush` for each destination with
its original name and transport. Enqueue each batch once. The outbox
saves the serialized events, including their run IDs and timestamps.
Transport configuration stays with the caller, who manages the database,
transports and flush schedule.

- `enqueue(eventOrBatch, names)` validates and saves all deliveries atomically.
  For an existing client, use `outbox.transport(["catalog", "audit"])` as its
  transport. A successful emit means the events were queued locally.
- `flush(name, transport, { limit, leaseMs, signal })` sends up to 100 events
  by default. It calls `emit` in order and removes each acknowledged delivery.
  A failure rejects the call and leaves the failed event first for retry.
  Run flushes outside application transactions. Use a separate connection
  if the application holds transactions open across asynchronous work.
- The result is `{ delivered, busy }`. When another worker holds the first
  event, `busy` is true. A crashed worker's claim expires after 60 seconds
  by default. Set `leaseMs` longer than one send including retries.
  `pending()` returns a map of nonempty destinations, including in-flight work.

Delivery is **at least once**. A lost acknowledgement or an expired claim
can cause a duplicate. Use a receiver that deduplicates replays. Run
`node examples/durable-delivery.mjs` after building to try the
[recovery example](examples/durable-delivery.mjs).

## Timeouts and cancellation

`HttpTransport` uses a 5 second request timeout by default. Set `timeoutMs` to change it or use `0` to disable it. `emit` and `emitBatch` accept an `AbortSignal`; the built-in transports stop at cancellation boundaries, and the HTTP transport also cancels fetch and response-body reads.

Transient HTTP responses are retried twice by default. Set `maxRetries` to
control the count and `retryDelayMs` to set the initial backoff. The timeout
covers all attempts. A retried POST can deliver an event more than once.

The transport sends up to 16 requests concurrently by default. Set
`maxConcurrentRequests` to change the limit. Requests waiting for a slot can be
cancelled with their signal. The request timeout starts when a slot is available.

Caller cancellation rejects with `OpenLineageAbortError`. An HTTP timeout rejects with `OpenLineageTimeoutError`.

Cancellation during ordered batch fallback or composite fan-out uses `OpenLineageDeliveryAbortError`, which extends `OpenLineageAbortError` and includes the completed indexes. Timeouts in those paths use `OpenLineageDeliveryTimeoutError`, which extends `OpenLineageTimeoutError`.

To include time in the request queue, give the caller a deadline. This example
reuses `start` from the quick start and allows 15 seconds overall, including
up to 10 seconds for HTTP attempts and retry delays.

```ts
import { HttpTransport } from "openlineage/transport/http";

const http = new HttpTransport({ url: "http://localhost:5000", timeoutMs: 10_000 });
await http.emit(start, { signal: AbortSignal.timeout(15_000) });
```

## Standard and custom facets

Append this example to the first script after `await client.emit(start)`.
It finishes the same run with a quality score and an output schema. Use
this completion event in place of the plain `COMPLETE` event in the batch
example.

Standard facets have generated types based on the included OpenLineage schemas. For example, `SchemaDatasetFacet` models a dataset schema facet, and `SQLJobFacet` models a SQL job facet.

Custom facets use the OpenLineage base facet fields and can carry application-specific data:

```ts
import {
  withFacetMetadata,
  withStandardFacetMetadata,
  type BaseFacet,
  type SchemaDatasetFacet,
} from "openlineage";

interface QualityRunFacet extends BaseFacet {
  score: number;
}

const quality: QualityRunFacet = withFacetMetadata(
  { score: 0.99 },
  "https://github.com/example/warehouse-jobs",
  "https://example.com/schemas/quality-run-facet/1-0-0",
);

const schema: SchemaDatasetFacet = withStandardFacetMetadata(
  "dataset",
  "schema",
  { fields: [{ name: "order_id", type: "BIGINT" }] },
  "https://github.com/example/warehouse-jobs",
);

const enrichedRun = createRunEvent({
  eventType: "COMPLETE",
  producer: "https://github.com/example/warehouse-jobs",
  run: {
    runId,
    facets: { quality },
  },
  job: { namespace: "warehouse", name: "daily-orders" },
  outputs: [{
    namespace: "warehouse",
    name: "analytics.daily_orders",
    facets: { schema },
  }],
});

await client.emit(enrichedRun);
```

`withStandardFacetMetadata` selects the immutable schema URL for the chosen standard facet and supplies the producer metadata.

Use the `openlineage/spec/OpenLineage.json` and `openlineage/spec/facets/*` package subpaths to access the source JSON Schemas.

## Trace a column to its source

Use `createDatasetLineage` to describe flat input and output schemas together.
Each input has a local alias. The builder indexes the field names, checks
every reference and writes physical dataset names into the event.

Add `quality.assertions` and `quality.columnMetrics` to a checked input. The builder
validates field names and attaches the standard input facets with the producer
and schema URLs. For Deequ, use `quality: { assertions: result.openLineageAssertions() }`.
Metrics and assertions are copied when the event's datasets are built.

This example records three payments. The output column `amount` comes from
`totalMinor`, converted from cents to dollars. Run it with the local
`marquez-typescript` package and its PGlite dependency installed.

```ts
import { createDatasetLineage, createRunEvent, createRunId, HttpTransport, OpenLineageClient } from "openlineage";
import { Marquez, MarquezClient } from "marquez-typescript";
import { PgliteDatabase } from "marquez-typescript/pglite";

const producer = "https://example.org/settlements";
const lineage = createDatasetLineage({
  producer,
  inputs: {
    journal: {
      namespace: "loans", name: "payments", version: "9007199254740993",
      rowCount: 3, fields: [{ name: "totalMinor", type: "BIGINT" }],
      quality: {
        assertions: [{ assertion: "complete", column: "totalMinor", success: true, status: "pass" }],
        columnMetrics: { totalMinor: { nullCount: 0, sum: 8250 } },
      },
    },
  },
  outputs: [{
    namespace: "ledger", name: "receipts", version: "9007199254740995",
    rowCount: 3,
    fields: [{
      name: "amount", type: "NUMERIC(20,2)",
      inputFields: [{
        input: "journal", field: "totalMinor",
        transformations: [{ type: "DIRECT", subtype: "TRANSFORMATION", description: "totalMinor / 100" }],
      }],
    }],
  }],
});
const runId = createRunId();
const event = createRunEvent({
  producer, eventType: "COMPLETE", run: { runId },
  job: { namespace: "loans", name: "settle" }, ...lineage,
});
const app = await Marquez.create({ database: await PgliteDatabase.open() });
try {
  const transport = new HttpTransport({ url: "http://marquez.test", requestHandler: app.fetch });
  await new OpenLineageClient({ transport }).emit(event);
  const client = new MarquezClient({ fetch: app.fetch });
  const receipts = await client.getDataset("ledger", "receipts");
  console.log(receipts.columnLineage);
} finally {
  await app.close();
}
```

Supply versions as strings to keep every digit. Row counts are nonnegative
safe integers. They travel in the input and output statistics for this run.
Use one alias per physical input and list each field once. Omit
`inputFields` for an unspecified mapping or pass `[]` for a known constant.
For nested schemas, use `withStandardFacetMetadata` directly.

The `requestHandler` option builds a fresh Web `Request` for each attempt
and delivers it to the application in process. The URL supplies the route.
For a remote collector, provide its URL and use the default HTTP client.

## Custom transports

Implement `EventTransport` to send events to another destination:

```ts
import type { EventTransport } from "openlineage";

const transport: EventTransport = {
  async emit(event) {
    await queue.publish(JSON.stringify(event));
  },
};
```

`ConsoleTransport` writes JSON lines through `console.info` by default. Pass a writer callback to direct output elsewhere; synchronous and Promise-returning writers are both supported, and the transport awaits each write. Callbacks can accept an optional second `EmitOptions` argument to use the caller's `AbortSignal` with asynchronous output.

Use `CompositeTransport` to send each event to multiple destinations:

```ts
import {
  CompositeTransport,
  ConsoleTransport,
  HttpTransport,
} from "openlineage";

const transport = new CompositeTransport([
  new HttpTransport({ url: "http://localhost:5000" }),
  new ConsoleTransport(),
]);
```

Pass `{ continueOnFailure: true }` to attempt every destination and receive an `OpenLineageAggregateDeliveryError` after all destinations have been tried. The error includes zero-based completed and failed destination indexes.

## Runtime support

The HTTP transport uses the standard `fetch`, `Headers`, and `AbortController` APIs. It works in Node.js 22.15 or newer, Bun, Deno, browsers, and other runtimes that provide those web APIs.

## Tests and coverage

Run the test suite with Node's built-in test runner:

```sh
npm test
```

Print a coverage report with:

```sh
npm run coverage
```

CI runs the test suite, and `npm run coverage` prints line, branch, and function coverage for local review.

## Size the HTTP request queue

`HttpTransport` captures and validates the JSON when you call `emit` or
`emitBatch`. You can reuse a run event for `COMPLETE` while its `START`
is queued. Each retry sends the same bytes as the first attempt.

`maxConcurrentRequests` defaults to 16. With a value of two, if request A
is sleeping before a retry and request B is in flight, request C stays
queued. A keeps its slot across attempts and backoff. The next waiter takes
the slot when A or B finishes.

The transport starts `timeoutMs` after acquiring a slot. Pass an abort signal
to the emit call to include time spent waiting in the queue in the caller's
deadline.

## Retry a single destination

This example sends one event to two destinations. The second fails before accepting it. Retry the outstanding destinations using the original event, then close the composite once. For a lost acknowledgement, use a receiver that deduplicates the original payload.

```ts
import { CompositeTransport, createRunEvent, createRunId, OpenLineageDeliveryError, type EventTransport } from "openlineage";

const event = createRunEvent({
  eventType: "START", producer: "https://example.com/jobs", run: { runId: createRunId() },
  job: { namespace: "warehouse", name: "orders" },
});
let offline = true;
const targets: EventTransport[] = ["audit", "catalog"].map(name => ({
  async emit() {
    if (name === "catalog" && offline) throw new Error("offline");
    console.log("accepted", name);
  },
  async close() { console.log("closed", name); },
}));
const output = new CompositeTransport(targets);
try {
  await output.emit(event);
} catch (error) {
  if (!(error instanceof OpenLineageDeliveryError) || error.progress.unit !== "transport") throw error;
  offline = false;
  for (const [index, target] of targets.entries()) {
    if (!error.progress.completedIndexes.includes(index)) await target.emit(event);
  }
} finally {
  await output.close();
}
```

## Resource cleanup

Use `await using` with `OpenLineageClient` and `CompositeTransport` to call `close()` on
scope exit.

The client closes its transport. When you give a composite transport to a client, let
the client own cleanup.

## Narrow caught errors

Import `isOpenLineageHttpError` from `openlineage` or `openlineage/errors`.
`isOpenLineageHttpError(error, 429)` narrows `error.status` to `429`. Pass
several values to match any of them, or just `error` to match the class.

## Development

Build and check the package from a local checkout.

```sh
npm install
npm run build
npm run typecheck
npm test
```

### Track progress across cancellation

Use the transport error’s progress information to see how far delivery got.
The fixtures check that cancellation and timeout keep the original reason
alongside that progress.

```sh
npm run build
node --test test/transport.test.mjs
```

## Supported features

- Covers the OpenLineage 2.0.2 event model and all 39 standard facet schemas.
- Preserves schema-defined extension points in standard facets and supports typed custom facets.
- Validates standard facet payloads against their bundled schema URLs and preserves custom facets.
- Creates run, job, and dataset events with consistent timestamps and schema URLs.
- Generates UUID run IDs through the standard Web Crypto API.
- Sends single events and event batches through the OpenLineage HTTP API.
- Honors cancellation signals across built-in dispatch and HTTP response processing.
- Fans events out to multiple destinations with `CompositeTransport`.
- Saves events in SQLite on Node.js and retries each destination independently after a restart.
- Supports custom transports and fetch-capable runtimes.
- Includes the source JSON Schemas used to generate standard facet types.
