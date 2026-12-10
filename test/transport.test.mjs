import assert from "node:assert/strict";
import { test } from "node:test";
import {
  OpenLineageAbortError,
  OpenLineageAggregateDeliveryError,
  OpenLineageDeliveryAbortError,
  OpenLineageDeliveryError,
  OpenLineageDeliveryTimeoutError,
  OpenLineageHttpError,
  OpenLineageTimeoutError,
  OpenLineageTransportError,
  throwIfAborted,
} from "../dist/transport.js";

const progress = {
  unit: "event",
  total: 3,
  completedIndexes: [0],
  failedIndexes: [1],
};

function abortWith(reason) {
  const controller = new AbortController();
  controller.abort(reason);
  return controller.signal;
}

test("transport error classes retain names, details, causes, and immutable progress", () => {
  const rootCause = new Error("source");
  const base = new OpenLineageTransportError("transport", { cause: rootCause });
  assert.equal(base.name, "OpenLineageTransportError");
  assert.equal(base.cause, rootCause);

  const delivery = new OpenLineageDeliveryError("delivery", progress, rootCause);
  assert.equal(delivery.name, "OpenLineageDeliveryError");
  assert.equal(delivery.cause, rootCause);
  assert.deepEqual(delivery.progress, progress);
  assert.equal(Object.isFrozen(delivery.progress), true);
  assert.equal(Object.isFrozen(delivery.progress.completedIndexes), true);
  const deliveryWithoutCause = new OpenLineageDeliveryError("delivery", progress);
  assert.equal(deliveryWithoutCause.cause, undefined);

  const aggregate = new OpenLineageAggregateDeliveryError([rootCause], "aggregate", progress);
  assert.equal(aggregate.name, "OpenLineageAggregateDeliveryError");
  assert.deepEqual(aggregate.errors, [rootCause]);
  assert.deepEqual(aggregate.progress, progress);

  const http = new OpenLineageHttpError(503, "Unavailable", "retry");
  assert.equal(http.name, "OpenLineageHttpError");
  assert.equal(http.status, 503);
  assert.equal(http.responseBody, "retry");
  assert.match(http.message, /HTTP 503 Unavailable: retry/);
});

test("abort and timeout errors preserve their reason and delivery progress", () => {
  const cause = new Error("network cause");
  const abort = new OpenLineageAbortError(cause);
  assert.equal(abort.name, "OpenLineageAbortError");
  assert.equal(abort.message, "network cause");
  assert.equal(abort.cause, cause);
  assert.equal(new OpenLineageAbortError("cancel").message, "cancel");
  assert.equal(new OpenLineageAbortError().message, "OpenLineage operation was aborted.");

  const deliveryAbort = new OpenLineageDeliveryAbortError("cancel", progress, cause);
  assert.equal(deliveryAbort.name, "OpenLineageDeliveryAbortError");
  assert.deepEqual(deliveryAbort.progress, progress);
  assert.equal(deliveryAbort.cause, cause);

  const timeout = new OpenLineageTimeoutError(123, { cause });
  assert.equal(timeout.name, "OpenLineageTimeoutError");
  assert.equal(timeout.timeoutMs, 123);
  assert.equal(timeout.cause, cause);
  const deliveryTimeout = new OpenLineageDeliveryTimeoutError(123, progress, cause);
  assert.equal(deliveryTimeout.name, "OpenLineageDeliveryTimeoutError");
  assert.equal(deliveryTimeout.timeoutMs, 123);
  assert.deepEqual(deliveryTimeout.progress, progress);
  assert.equal(new OpenLineageDeliveryTimeoutError(12, progress).cause, undefined);
});

test("throwIfAborted is a no-op for active or missing signals", () => {
  assert.equal(throwIfAborted(), undefined);
  assert.equal(throwIfAborted(new AbortController().signal, progress), undefined);
});

test("throwIfAborted wraps caller reasons and preserves causes", () => {
  const reason = new Error("caller cancelled");
  assert.throws(() => throwIfAborted(abortWith(reason)), (error) => {
    assert.ok(error instanceof OpenLineageAbortError);
    assert.equal(error.cause, reason);
    return true;
  });

  assert.throws(() => throwIfAborted(abortWith("stop")), {
    name: "OpenLineageAbortError",
    message: "stop",
  });
  assert.throws(() => throwIfAborted(abortWith(7)), {
    name: "OpenLineageAbortError",
    message: "OpenLineage operation was aborted.",
  });
});

test("throwIfAborted retains existing abort errors and can attach a later cause", () => {
  const reason = new OpenLineageAbortError("already cancelled");
  assert.throws(() => throwIfAborted(abortWith(reason)), (error) => error === reason);
  const cause = new Error("later cause");
  assert.throws(() => throwIfAborted(abortWith(reason), undefined, cause), (error) => {
    assert.ok(error instanceof OpenLineageAbortError);
    assert.notEqual(error, reason);
    assert.equal(error.cause, cause);
    return true;
  });
});

test("throwIfAborted adds progress when caller cancellation interrupts delivery", () => {
  const reason = new OpenLineageAbortError("cancelled");
  assert.throws(() => throwIfAborted(abortWith(reason), progress), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryAbortError);
    assert.deepEqual(error.progress, progress);
    return true;
  });
  assert.throws(() => throwIfAborted(abortWith("cancelled"), progress), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryAbortError);
    assert.equal(error.message, "cancelled");
    return true;
  });
});

test("throwIfAborted preserves timeout identity and adds delivery progress", () => {
  const timeout = new OpenLineageTimeoutError(45);
  assert.throws(() => throwIfAborted(abortWith(timeout)), (error) => error === timeout);
  assert.throws(() => throwIfAborted(abortWith(timeout), undefined, new Error("cause")), (error) => {
    assert.ok(error instanceof OpenLineageTimeoutError);
    assert.notEqual(error, timeout);
    assert.equal(error.timeoutMs, 45);
    assert.equal(error.cause.message, "cause");
    return true;
  });
  assert.throws(() => throwIfAborted(abortWith(timeout), progress), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryTimeoutError);
    assert.equal(error.timeoutMs, 45);
    assert.deepEqual(error.progress, progress);
    return true;
  });
});
