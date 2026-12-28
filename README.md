# OpenLineage — Data lineage events for TypeScript and JavaScript

Describe how a job transforms input datasets into outputs. Use the `openlineage` SDK to create typed run events, attach metadata and send events to a console, an HTTP endpoint or a durable SQLite queue.

Node.js 22.15+ · [`openlineage` on npm](https://www.npmjs.com/package/openlineage) · [Quick start](#quick-start) · [Features](https://github.com/Lakehouse-Typescript/openlineage-typescript/blob/main/FEATURES.md) · [Guide](https://github.com/Lakehouse-Typescript/openlineage-typescript/blob/main/GUIDE.md) · [Ecosystem](https://github.com/Lakehouse-Typescript/lakehouse-ecosystem-docs) · [Apache 2.0](LICENSE)

<a id="install"></a>

## Quick start

```sh
npm install openlineage
```

## Create and send a run event

Use the console transport to inspect the event locally. When reporting a
run to a lineage service, keep one run ID for its start and completion.

Save this as `lineage.mts` and run `node --experimental-strip-types lineage.mts`.
The console prints one JSON event with type `START`, a fresh run ID, and the
input and output datasets for the `daily-orders` job.

```ts
import {
  createRunId,
  createRunEvent,
  ConsoleTransport,
  OpenLineageClient,
} from "openlineage";

const client = new OpenLineageClient({
  transport: new ConsoleTransport(),
});

const runId = createRunId();
const start = createRunEvent({
  eventType: "START",
  producer: "https://github.com/example/warehouse-jobs",
  run: { runId },
  job: { namespace: "warehouse", name: "daily-orders" },
  inputs: [{ namespace: "warehouse", name: "raw.orders" }],
  outputs: [{ namespace: "warehouse", name: "analytics.daily_orders" }],
});

await client.emit(start);
```

To send the event to an OpenLineage server, import `HttpTransport` in place
of `ConsoleTransport` and use `new HttpTransport({ url: "http://localhost:5000" })`
for the transport. Set the URL to your server’s base address.

To store an event and read it back, try the
[local Marquez example](https://github.com/Lakehouse-Typescript/lakehouse-ecosystem-docs/blob/main/docs/guides/openlineage-marquez.md).
It sends a completed run directly to an in-memory Marquez instance.

## Standard and custom facets

[Attach facets](https://github.com/Lakehouse-Typescript/openlineage-typescript/blob/main/GUIDE.md#standard-and-custom-facets) to describe schema, ownership and other metadata.

## Save events for delivery after a restart

[Persist events in SQLite](https://github.com/Lakehouse-Typescript/openlineage-typescript/blob/main/GUIDE.md#save-events-for-delivery-after-a-restart) and resume delivery when the process restarts.

## Retry a single destination

[Track each destination separately](https://github.com/Lakehouse-Typescript/openlineage-typescript/blob/main/GUIDE.md#retry-a-single-destination) so completed deliveries stay complete.

[Event batches](https://github.com/Lakehouse-Typescript/openlineage-typescript/blob/main/GUIDE.md#send-a-batch) · [TypeScript setup](https://github.com/Lakehouse-Typescript/openlineage-typescript/blob/main/GUIDE.md#typescript-setup) · [Third-party notices](THIRD_PARTY_NOTICES.md)
