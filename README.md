# OpenLineage - Track job inputs and outputs in TypeScript and JavaScript

Record which datasets a job reads and writes. The `openlineage` SDK lets you add metadata to typed run events in TypeScript or JavaScript. Print events to the console, send them over HTTP or queue them in SQLite.

Node.js 22.15+ · [`openlineage` on npm](https://www.npmjs.com/package/openlineage) · [Quick start](#quick-start) · [Install from source](#install-from-source) · [Look up the recorded job](#look-up-the-recorded-job) · [Features](https://github.com/Lakehouse-Typescript/openlineage-typescript/blob/main/FEATURES.md) · [Guide](https://github.com/Lakehouse-Typescript/openlineage-typescript/blob/main/GUIDE.md) · [Ecosystem](https://github.com/Lakehouse-Typescript/lakehouse-ecosystem-docs) · [Apache 2.0](LICENSE)

<a id="install"></a>

## Quick start

Install the SDK to trace a job that turns raw orders into a daily summary.

```sh
npm install openlineage
```

Already running dbt? [Import a manifest and its run results](GUIDE.md#import-dbt-runs)
to publish the tables each model read and wrote.

## Create and send a run event

Use `ConsoleTransport` to see what the job would send to a lineage service. Give the start and completion events the same run ID.

Save this as `lineage.mts` and run `node --experimental-strip-types lineage.mts`.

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

The `START` event shows a new run ID for `daily-orders` and links its input, `raw.orders`, to its output, `analytics.daily_orders`.

## Send events over HTTP

Import `HttpTransport` in place of `ConsoleTransport` and set `transport` to `new HttpTransport({ url: "http://localhost:5000" })`. Supply your server’s base URL. The client adds `/api/v1/lineage` for individual events.

The [local Marquez example](https://github.com/Lakehouse-Typescript/lakehouse-ecosystem-docs/blob/main/docs/guides/openlineage-marquez.md) shows how to store a completed run in memory and read it back.

## Standard and custom facets

[Attach facets](https://github.com/Lakehouse-Typescript/openlineage-typescript/blob/main/GUIDE.md#standard-and-custom-facets) to describe schema, ownership and other metadata.

## Save events for delivery after a restart

[Persist events in SQLite](https://github.com/Lakehouse-Typescript/openlineage-typescript/blob/main/GUIDE.md#save-events-for-delivery-after-a-restart) and resume delivery when the process restarts.

## Retry a single destination

[Track each destination separately](https://github.com/Lakehouse-Typescript/openlineage-typescript/blob/main/GUIDE.md#retry-a-single-destination) so a retry reaches just the destination that still needs the event.

## Look up the recorded job

Send the example’s run events to [a local Marquez instance](https://github.com/Lakehouse-Typescript/lakehouse-ecosystem-docs/blob/main/docs/guides/openlineage-marquez.md). Search the same namespace for `daily_sales` and compare its inputs and outputs with the dataset names in your event.

[Event batches](https://github.com/Lakehouse-Typescript/openlineage-typescript/blob/main/GUIDE.md#send-a-batch) · [TypeScript setup](https://github.com/Lakehouse-Typescript/openlineage-typescript/blob/main/GUIDE.md#typescript-setup) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## Run the example locally

From the repository root, run `npm run demo` after installing dependencies to try the [local example](examples/durable-delivery.mjs). Check that both events reach the receiver and the outbox ends empty.

## Install from source

Run these commands from the repository root to test the package in a temporary project. The final command prints `createRunId`, confirming that the installed package exports it.

```sh
npm install
app=$(mktemp -d)
npm pack --silent --pack-destination "$app"
npm --prefix "$app" install "$app"/*.tgz
(cd "$app" && node --input-type=module -e "import { createRunId } from 'openlineage'; console.log(createRunId.name)")
```
