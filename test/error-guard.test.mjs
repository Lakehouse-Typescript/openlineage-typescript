import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  OpenLineageHttpError, isOpenLineageHttpError,
} from 'openlineage/errors';
import { isOpenLineageHttpError as fromRoot } from 'openlineage';

test('isOpenLineageHttpError matches the public class and status', () => {
  assert.equal(fromRoot, isOpenLineageHttpError);
  const error = new OpenLineageHttpError(429, 'Too Many Requests', '');
  assert.ok(isOpenLineageHttpError(error));
  assert.ok(isOpenLineageHttpError(error, 429));
  assert.ok(isOpenLineageHttpError(error, -1, 429));
  assert.equal(isOpenLineageHttpError(error, -1), false);
  assert.equal(isOpenLineageHttpError({ status: 429 }), false);
  assert.equal(isOpenLineageHttpError(null), false);
});
