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
