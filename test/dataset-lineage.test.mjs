import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDatasetLineage,
  createRunEvent,
  createRunId,
  HttpTransport,
  OpenLineageClient,
  STANDARD_FACET_SCHEMA_URLS,
} from "../dist/index.js";

const producer = "https://example.org/settlements";

function options() {
  return {
    producer,
    inputs: {
      journal: {
        namespace: "loans", name: "payments", version: "9007199254740993", rowCount: 3,
        fields: [{ name: "totalMinor", type: "BIGINT" }, { name: "dueDate", type: "DATE" }],
      },
    },
    outputs: [{
      namespace: "ledger", name: "receipts", version: "9007199254740995", rowCount: 3,
      fields: [{
        name: "amount", type: "NUMERIC(20,2)", description: "Amount paid",
        inputFields: [{
          input: "journal", field: "totalMinor",
          transformations: [{ type: "DIRECT", subtype: "TRANSFORMATION", description: "totalMinor / 100" }],
        }],
      }, { name: "created_at", type: "TIMESTAMP" }],
    }],
  };
}

function event(lineage) {
  return createRunEvent({
    producer, eventType: "COMPLETE", run: { runId: createRunId() },
    job: { namespace: "loans", name: "settle" }, ...lineage,
  });
}

test("a settlement binds physical field references to the schema and separates per-run counts", async () => {
  const config = options();
  const lineage = createDatasetLineage(config);
  config.inputs.journal.fields[0].name = "renamed";
  config.outputs[0].fields[0].inputFields[0].transformations[0].description = "changed";
  const expected = event(lineage);
  let stored;
  const client = new OpenLineageClient({
    transport: new HttpTransport({
      url: "http://marquez.test",
      requestHandler: async (request) => {
        assert.equal(request.url, "http://marquez.test/api/v1/lineage");
        assert.equal(request.method, "POST");
        assert.equal(request.headers.get("content-type"), "application/json");
        stored = await request.json();
        return new Response(null, { status: 201 });
      },
    }),
  });
  await client.emit(expected);
  assert.deepEqual(stored, expected);
  const [input] = stored.inputs;
  const [output] = stored.outputs;
  assert.equal(input.facets.version.datasetVersion, "9007199254740993");
  assert.equal(output.facets.version.datasetVersion, "9007199254740995");
  assert.equal(input.inputFacets.inputStatistics.rowCount, 3);
  assert.equal(output.outputFacets.outputStatistics.rowCount, 3);
  assert.equal(output.outputFacets.outputStatistics._schemaURL, STANDARD_FACET_SCHEMA_URLS.output.outputStatistics);
  assert.deepEqual(input.facets.schema.fields, options().inputs.journal.fields);
  assert.deepEqual(output.facets.schema.fields[0], { name: "amount", type: "NUMERIC(20,2)", description: "Amount paid" });
  assert.deepEqual(output.facets.columnLineage.fields, {
    amount: { inputFields: [{
      namespace: "loans", name: "payments", field: "totalMinor",
      transformations: [{ type: "DIRECT", subtype: "TRANSFORMATION", description: "totalMinor / 100" }],
    }] },
  });
});

test("joins preserve alias boundaries, field order and literal object keys", () => {
  const data = createDatasetLineage({
    producer,
    inputs: {
      constructor: { namespace: "a.b", name: "c", fields: [{ name: "id" }] },
      ["__proto__"]: { namespace: "a", name: "b.c", fields: [{ name: "id" }] },
    },
    outputs: [{
      namespace: "a.b", name: "c", rowCount: 0,
      fields: [
        { name: "__proto__", inputFields: [{ input: "__proto__", field: "id" }, { input: "constructor", field: "id" }] },
        { name: "constant", inputFields: [] },
      ],
    }],
  });
  const [output] = JSON.parse(JSON.stringify(event(data))).outputs;
  assert.equal(output.outputFacets.outputStatistics.rowCount, 0);
  assert.deepEqual(output.facets.columnLineage.fields["__proto__"].inputFields, [
    { namespace: "a", name: "b.c", field: "id" },
    { namespace: "a.b", name: "c", field: "id" },
  ]);
  assert.deepEqual(output.facets.columnLineage.fields.constant.inputFields, []);
  assert.equal(data.inputs[0].inputFacets, undefined);
  assert.equal(output.facets.version, undefined);
});

test("a schema with omitted references leaves the column facet unspecified", () => {
  const config = options();
  config.outputs[0].fields.shift();
  delete config.outputs[0].rowCount;
  const output = event(createDatasetLineage(config)).outputs[0];
  assert.equal(output.facets.columnLineage, undefined);
  assert.equal(output.outputFacets, undefined);
});

test("ambiguous definitions, dangling fields and invalid counts are rejected while building", () => {
  const cases = [
    [(config) => { config.inputs.alias = { ...config.inputs.journal, version: "other" }; }, /Duplicate dataset/],
    [(config) => { config.outputs.push(config.outputs[0]); }, /Duplicate dataset/],
    [(config) => { config.inputs.journal.fields.push({ name: "totalMinor" }); }, /Duplicate field/],
    [(config) => { config.outputs[0].fields.push({ name: "amount" }); }, /Duplicate field/],
    [(config) => { config.outputs[0].fields[0].inputFields[0].input = "toString"; }, /Unknown input/],
    [(config) => { config.outputs[0].fields[0].inputFields[0].field = "missing"; }, /Unknown field/],
    [(config) => { config.outputs[0].fields[0].inputFields[0].transformations[0].type = "UNKNOWN"; }, /transformation type/],
    [(config) => { config.inputs.journal.version = 9007199254740992; }, /dataset version/],
    [(config) => { config.outputs[0].name = " "; }, /dataset name/],
  ];
  for (const [edit, reason] of cases) {
    const config = options();
    edit(config);
    assert.throws(() => createDatasetLineage(config), reason);
  }
  for (const count of [-1, 0.1, 2 ** 53, "3", NaN, Infinity]) {
    const config = options();
    config.outputs[0].rowCount = count;
    assert.throws(() => createDatasetLineage(config), /safe row count/);
  }
});

test("quality observations travel with the checked input and stay detached from mutable reports", () => {
  const config = options();
  const quality = {
    assertions: [
      { assertion: "complete", name: "required", success: true, status: "pass", column: "dueDate" },
      { assertion: "range", success: false, status: "fail", severity: "warn", params: { min: 0 } },
      { assertion: "valid", success: false, status: "error", severity: "error" },
    ],
    columnMetrics: { totalMinor: { sum: 90, nullCount: 0, quantiles: { "0.5": 25 } } },
  };
  config.inputs.journal.quality = quality;
  const lineage = createDatasetLineage(config);
  quality.assertions[1].params.min = -99;
  quality.columnMetrics.totalMinor.quantiles["0.5"] = 11;
  const [input] = JSON.parse(JSON.stringify(event(lineage))).inputs;
  const { dataQualityAssertions, dataQualityMetrics, inputStatistics } = input.inputFacets;
  assert.equal(input.facets.dataQualityMetrics, undefined);
  assert.equal(dataQualityAssertions._schemaURL, STANDARD_FACET_SCHEMA_URLS.input.dataQualityAssertions);
  assert.equal(dataQualityAssertions.assertions[1].params.min, 0);
  assert.deepEqual(dataQualityAssertions.assertions.map(a => a.status), ["pass", "fail", "error"]);
  assert.equal(dataQualityMetrics._schemaURL, STANDARD_FACET_SCHEMA_URLS.input.dataQualityMetrics);
  assert.equal(dataQualityMetrics._producer, producer);
  assert.equal(dataQualityMetrics.rowCount, inputStatistics.rowCount);
  assert.equal(dataQualityMetrics.columnMetrics.totalMinor.quantiles["0.5"], 25);
});

test("quality observations check field references, verdicts and finite measurements", () => {
  const config = options();
  delete config.inputs.journal.rowCount;
  const build = quality => {
    config.inputs.journal.quality = quality;
    return createDatasetLineage(config).inputs[0].inputFacets;
  };
  const assertions = [{ assertion: "valid", success: true }];
  assert.deepEqual(build({ assertions }).dataQualityAssertions.assertions, assertions);
  assert.equal(build({ columnMetrics: {} }).dataQualityMetrics.rowCount, undefined);
  for (const extra of [
    { column: "missing" }, { severity: "fatal" }, { status: "skip" }, { status: "unknown" },
    { success: false, status: "pass" }, { success: 1 }, { assertion: "" },
  ]) {
    assert.throws(() => build({ assertions: [{ ...assertions[0], ...extra }] }), /quality/);
  }
  assert.throws(() => build({ columnMetrics: { missing: {} } }), /Unknown quality field/);
  for (const metrics of [
    { count: -1 }, { nullCount: 0.5 }, { distinctCount: 2 ** 53 },
    { sum: Infinity }, { max: NaN }, { quantiles: { "0.5": -Infinity } },
  ]) {
    assert.throws(() => build({ columnMetrics: { totalMinor: metrics } }), RangeError);
  }
});
