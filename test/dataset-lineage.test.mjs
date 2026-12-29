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
