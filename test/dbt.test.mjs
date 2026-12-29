import assert from "node:assert/strict";
import { test } from "node:test";
import { assertValidOpenLineageEvent } from "openlineage";
import { createDbtRunEvents } from "openlineage/dbt";

const options = {
  producer: "https://example.org/analytics",
  jobNamespace: "dbt/shop",
  datasetNamespace: "duckdb://shop",
};
const invocation = "998240be-6494-42ad-a35f-f9317aac3b3e";
const start = "2026-06-01T12:01:00.000Z";
const end = "2026-06-01T12:01:03.000Z";
const seed = "seed.shop.orders";
const source = "source.shop.raw.customers";
const ephemeral = "model.shop.positive";
const model = "model.shop.total";
const snapshot = "snapshot.shop.history";

function node(id, parents = [], extra = {}) {
  return {
    unique_id: id,
    resource_type: id.split(".")[0],
    database: "shop",
    schema: "main",
    name: id.split(".").at(-1),
    relation_name: null,
    config: { materialized: "table" },
    depends_on: { nodes: parents },
    ...extra,
  };
}

function result(id, status = "success") {
  return {
    unique_id: id,
    status,
    timing: [
      { name: "execute", started_at: "2026-06-01T12:01:01Z", completed_at: end },
      { name: "compile", started_at: start, completed_at: "2026-06-01T12:01:01Z" },
    ],
  };
}

function artifacts() {
  const manifest = {
    metadata: { invocation_id: invocation },
    nodes: {
      [seed]: node(seed, [], { depends_on: { macros: [] } }),
      [ephemeral]: node(ephemeral, [seed, source], { config: { materialized: "ephemeral" } }),
      [model]: node(model, [ephemeral, seed], { alias: "order_totals" }),
      [snapshot]: node(snapshot, [model]),
    },
    sources: { [source]: node(source, [], { identifier: "people", schema: "raw" }) },
  };
  const results = {
    metadata: { invocation_id: invocation, generated_at: end, invocation_started_at: start },
    args: { which: "build" },
    results: [
      result(seed), result(ephemeral, "no-op"), result(model),
      result("test.shop.positive_total", "pass"), result(snapshot),
    ],
  };
  return { manifest, results };
}

test("dbt events trace physical inputs through ephemeral models and link aliases", () => {
  const { manifest, results } = artifacts();
  const events = createDbtRunEvents(manifest, results, options);
  assert.deepEqual(events.map((event) => event.job.name), [seed, seed, model, model, snapshot, snapshot]);
  for (const event of events) assertValidOpenLineageEvent(event);
  const [begin, complete] = events.slice(2);
  assert.equal(begin.eventTime, start);
  assert.equal(complete.eventTime, end);
  assert.equal(begin.eventType, "START");
  assert.equal(complete.eventType, "COMPLETE");
  assert.equal(begin.outputs, undefined);
  assert.equal(begin.run.runId, complete.run.runId);
  assert.equal(begin.run.facets.tags.tags[0].value, invocation);
  assert.equal(begin.job.namespace, options.jobNamespace);
  assert.deepEqual(begin.inputs, [
    { namespace: options.datasetNamespace, name: "shop.main.orders" },
    { namespace: options.datasetNamespace, name: "shop.raw.people" },
  ]);
  assert.deepEqual(complete.inputs, begin.inputs);
  assert.deepEqual(complete.outputs, [{ namespace: options.datasetNamespace, name: "shop.main.order_totals" }]);
  assert.deepEqual(events[4].inputs, complete.outputs);
  assert.deepEqual(events[1].inputs, []);
});

test("dbt run IDs stay stable across replays and result selection, and isolate jobs and invocations", () => {
  const { manifest, results } = artifacts();
  const events = createDbtRunEvents(manifest, results, options);
  assert.equal(new Set(events.map((e) => e.run.runId)).size, 3);
  assert.deepEqual(createDbtRunEvents(manifest, results, options), events);
  results.results = [result(model)];
  const runId = () => createDbtRunEvents(manifest, results, options)[0].run.runId;
  assert.equal(runId(), events[2].run.runId);
  assert.match(runId(), /^[a-f0-9]{8}-[a-f0-9]{4}-5[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  const other = createDbtRunEvents(manifest, results, { ...options, jobNamespace: "another" });
  assert.notEqual(runId(), other[0].run.runId);
  manifest.metadata.invocation_id = results.metadata.invocation_id = "deedeed0-af55-43f1-bc30-1f0af8c43cc3";
  assert.notEqual(runId(), events[2].run.runId);
});

test("only executions report writes, including retries of execution commands", () => {
  const { manifest, results } = artifacts();
  results.results = [result(model), result(ephemeral), result(snapshot, "skipped")];
  for (const which of ["compile", "test", "show", "docs generate", "parse"]) {
    for (const args of [{ which }, { which: "retry", retry_command: which }]) {
      assert.deepEqual(createDbtRunEvents(manifest, { ...results, args }, options), []);
    }
  }
  for (const [which, id] of [["seed", seed], ["run", model], ["snapshot", snapshot], ["build", model]]) {
    for (const args of [{ which }, { which: "retry", retry_command: which }]) {
      const input = { ...results, args, results: [result(id), result(ephemeral), result("model.shop.skip", "skipped")] };
      assert.equal(createDbtRunEvents(manifest, input, options).length, 2);
    }
  }
});

test("a failed model reports its inputs and carries its compiled SQL only by request", () => {
  const { manifest, results } = artifacts();
  const code = "select 'private query' as value";
  for (const status of ["error", "partial success", "fail"]) {
    results.results = [{ ...result(model, status), compiled_code: code, message: "private error", relation_name: "shop.main.order_totals" }];
    const failed = createDbtRunEvents(manifest, results, options);
    assert.deepEqual(failed.map((e) => e.eventType), ["START", "FAIL"]);
    assert.equal(failed[1].inputs.length, 2);
    assert.deepEqual(failed[1].outputs, []);
    assert.doesNotMatch(JSON.stringify(failed), /private/);
    const optIn = createDbtRunEvents(manifest, results, { ...options, includeSql: true });
    assert.equal(optIn[1].job.facets.sql.query, code);
    assert.doesNotMatch(JSON.stringify(optIn), /private error/);
  }
});

test("the manifest parent map and invocation timestamps fill omitted node details", () => {
  const { manifest, results } = artifacts();
  delete manifest.nodes[model].depends_on;
  manifest.parent_map = { [model]: [seed] };
  manifest.nodes[seed].database = null;
  manifest.nodes[seed].alias = 'a.b"c';
  results.results = [{ ...result(model), timing: [] }];
  const [begin, complete] = createDbtRunEvents(manifest, results, options);
  assert.equal(begin.eventTime, start);
  assert.equal(complete.eventTime, end);
  assert.equal(begin.inputs[0].name, 'main."a.b""c"');
});

test("mismatched, ambiguous and incomplete dbt artifacts fail before delivery", () => {
  for (const [modify, pattern] of [
    [(m) => { m.metadata.invocation_id = "other"; }, /invocation_id/],
    [(_, r) => { delete r.metadata.invocation_id; }, /invocation_id/],
    [(_, r) => { r.args = { which: "retry" }; }, /command/],
    [(_, r) => { r.results.push(result(model)); }, /Duplicate dbt result/],
    [(_, r) => { r.results = [result(model, "unknown")]; }, /status/],
    [(_, r) => { r.results[0].timing[0].completed_at = start; }, /timing/],
    [(_, r) => { r.results[0].timing[0].started_at = "tomorrow"; }, /timing/],
    [(m) => { delete m.sources[source]; }, /Missing dbt node/],
    [(m) => { delete m.nodes[model]; }, /Missing dbt node/],
    [(m) => { m.nodes[model].unique_id = seed; }, /Mismatched dbt node/],
    [(m) => { m.nodes[ephemeral].depends_on.nodes.push(ephemeral); }, /Cyclic/],
    [(m) => { m.nodes[ephemeral].depends_on.nodes.push(model); }, /Cyclic/],
    [(m) => { delete m.nodes[model].depends_on; }, /depends_on.nodes/],
  ]) {
    const { manifest, results } = artifacts();
    modify(manifest, results);
    assert.throws(() => createDbtRunEvents(manifest, results, options), pattern);
  }
});
