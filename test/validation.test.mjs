import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertValidOpenLineageEvent, createDatasetEvent, createJobEvent, createRunEvent,
  HttpTransport, OpenLineageClient, OpenLineageValidationError,
} from '../dist/index.js';
import { makeEvent } from '../test-support/events.mjs';

test('validates the official event schema and reports invalid fields', () => {
  const valid = makeEvent();
  const invalid = [
    { ...valid, eventType: 'NOPE' },
    { ...valid, run: { runId: 'not-a-uuid' } },
    { ...valid, eventTime: 'yesterday' },
    { ...valid, producer: 'producer' },
    { ...valid, schemaURL: 'relative/schema' },
    { ...valid, job: { name: 'job' } },
    { ...valid, job: { namespace: '', name: 'job' } },
    { ...valid, inputs: [{ namespace: '  ', name: 'table' }] },
    { ...valid, outputs: [{ namespace: '', name: 'table' }] },
    { ...valid, inputs: [{ namespace: 'db', name: 'table', facets: { schema: {} } }] },
  ];
  for (const event of invalid) {
    assert.throws(() => assertValidOpenLineageEvent(event), (error) => {
      assert.ok(error instanceof OpenLineageValidationError);
      assert.ok(error.issues.length > 0);
      return true;
    });
  }
  assert.throws(() => createDatasetEvent({
    producer: valid.producer, dataset: { namespace: '', name: 'table' },
  }), OpenLineageValidationError);
  assert.doesNotThrow(() => assertValidOpenLineageEvent({ ...valid, dataset: null }));
  assert.throws(() => createRunEvent({ ...valid, eventType: 'NOPE' }), OpenLineageValidationError);
  assert.doesNotThrow(() => createJobEvent({ producer: valid.producer, job: valid.job }));
  assert.doesNotThrow(() => createDatasetEvent({ producer: valid.producer, dataset: valid.job }));
});

test('rejects invalid events before custom or HTTP delivery', async () => {
  const invalid = { ...makeEvent(), eventType: 'NOPE' };
  const client = new OpenLineageClient({ transport: { emit: async () => assert.fail('delivery should not run') } });
  await assert.rejects(client.emit(invalid), OpenLineageValidationError);
  await assert.rejects(client.emitBatch([makeEvent(), invalid]), OpenLineageValidationError);
  const http = new HttpTransport({ url: 'https://example.com', fetch: async () => assert.fail('fetch should not run') });
  await assert.rejects(http.emit(invalid), OpenLineageValidationError);
  await assert.rejects(http.emitBatch([makeEvent(), invalid]), OpenLineageValidationError);
  await assert.rejects(http.emit({ ...makeEvent(), toJSON: () => invalid }), OpenLineageValidationError);
});

test('checks each registered facet payload against its versioned schema', async () => {
  const { readFile } = await import('node:fs/promises');
  const { STANDARD_FACET_SCHEMA_URLS } = await import('../dist/index.js');
  for (const [kind, mapping] of Object.entries(STANDARD_FACET_SCHEMA_URLS)) {
    for (const [key, url] of Object.entries(mapping)) {
      const file = new URL(url).pathname.split('/').pop();
      const schema = JSON.parse(await readFile(new URL('../spec/facets/' + file, import.meta.url), 'utf8'));
      const definition = schema.$defs[url.split('/').pop()];
      const event = makeEvent();
      const invalid = { _schemaURL: url, _producer: event.producer };
      for (const name of Object.keys(definition.allOf[1].properties)) invalid[name] = null;
      const facets = { [key]: invalid };
      if (kind === 'run' || kind === 'job') event[kind].facets = facets;
      else if (kind === 'dataset') event.inputs = [{ ...event.job, facets }];
      else event[kind + 's'] = [{ ...event.job, [kind + 'Facets']: facets }];
      assert.throws(() => assertValidOpenLineageEvent(event), OpenLineageValidationError, url);
    }
  }
});

test('validates nested fields and preserves custom facets and extensions', async () => {
  const { STANDARD_FACET_SCHEMA_URLS } = await import('../dist/index.js');
  const event = makeEvent();
  const schema = {
    _producer: event.producer, _schemaURL: STANDARD_FACET_SCHEMA_URLS.dataset.schema,
    fields: [{ name: 'id', extra: true }], metadata: 'extension',
  };
  event.outputs = [{ ...event.job, facets: {
    'my/schema~1': schema,
    custom: { ...schema, _schemaURL: 'https://example.com/custom', fields: false },
  } }];
  assertValidOpenLineageEvent(event);
  schema.fields[0].name = 42;
  assert.throws(() => createRunEvent(event), (error) =>
    error.issues.some(({ path }) => path === '/outputs/0/facets/my~1schema~01/fields/0/name'));
  assert.throws(() => createDatasetEvent({ producer: event.producer, dataset: event.outputs[0] }),
    OpenLineageValidationError);
});

test('resolves HTTP and fragmentless references only for bundled schema documents', async () => {
  const { STANDARD_FACET_SCHEMA_URLS } = await import('../dist/index.js');
  const event = makeEvent();
  const canonical = STANDARD_FACET_SCHEMA_URLS.dataset.schema;
  const document = canonical.split('#')[0];
  const schema = { _producer: event.producer, _schemaURL: canonical, fields: [{ name: 42 }] };
  event.inputs = [{ ...event.job, facets: { schema } }];
  for (const url of [canonical, document, document + '#']) {
    for (const alias of [url, url.replace('https:', 'http:')]) {
      schema._schemaURL = alias;
      assert.throws(() => assertValidOpenLineageEvent(event), OpenLineageValidationError);
    }
  }
  schema._schemaURL = document.replace('openlineage.io', 'example.com');
  assertValidOpenLineageEvent(event);
});
