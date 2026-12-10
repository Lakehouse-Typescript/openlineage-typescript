import assert from "node:assert/strict";
import { test } from "node:test";
import * as api from "../dist/index.js";

test("the root entry point exports the OpenLineage version and event states", () => {
  assert.equal(api.OPENLINEAGE_SPEC_VERSION, "2.0.2");
  assert.equal(api.EventType, api.RunState);
  assert.deepEqual(Object.values(api.RunState), [
    "START",
    "RUNNING",
    "COMPLETE",
    "ABORT",
    "FAIL",
    "OTHER",
  ]);
  assert.equal(Object.isFrozen(api.RunState), true);
});

test("the standard facet registry exposes every entity key with immutable schema URLs", () => {
  const registry = api.STANDARD_FACET_SCHEMA_URLS;
  const expectedEntityKeys = ["run", "job", "dataset", "input", "output"];
  assert.deepEqual(Object.keys(registry), expectedEntityKeys);

  let facetCount = 0;
  for (const entity of expectedEntityKeys) {
    assert.equal(Object.isFrozen(registry[entity]), true);
    for (const [key, schemaURL] of Object.entries(registry[entity])) {
      facetCount += 1;
      assert.equal(typeof schemaURL, "string", `${entity}.${key} has a schema URL`);
      assert.match(schemaURL, /^https:\/\/openlineage\.io\/spec\/facets\//);
      assert.match(schemaURL, /#\/\$defs\//);
    }
  }
  assert.equal(Object.isFrozen(registry), true);
  assert.equal(facetCount, 41);
});

test("the facets entry point shares the root facet schema registry", async () => {
  const facets = await import("../dist/facets.js");
  assert.equal(facets.STANDARD_FACET_SCHEMA_URLS, api.STANDARD_FACET_SCHEMA_URLS);
});
