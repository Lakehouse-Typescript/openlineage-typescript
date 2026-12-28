import assert from "node:assert/strict";
import { test } from "node:test";
import { CompositeTransport } from "../dist/composite-transport.js";
import {
  OpenLineageAbortError,
  OpenLineageAggregateDeliveryError,
  OpenLineageDeliveryAbortError,
  OpenLineageDeliveryError,
  OpenLineageDeliveryTimeoutError,
  OpenLineageTimeoutError,
} from "../dist/transport.js";
import { makeEvent } from "../test-support/events.mjs";

test("CompositeTransport validates its destinations", () => {
  assert.throws(() => new CompositeTransport([]), RangeError);
  assert.throws(() => new CompositeTransport([null]), /Every composite transport/);
  assert.throws(() => new CompositeTransport([{}]), /Every composite transport/);
});

test("CompositeTransport sends events in order and forwards options", async () => {
  const order = [];
  const options = { signal: new AbortController().signal };
  const transports = [0, 1, 2].map((index) => ({
    async emit(event, receivedOptions) {
      order.push([index, event, receivedOptions]);
    },
  }));
  await new CompositeTransport(transports).emit(makeEvent(), options);
  assert.deepEqual(order.map(([index]) => index), [0, 1, 2]);
  assert.deepEqual(order.map(([, event]) => event), [makeEvent(), makeEvent(), makeEvent()]);
  assert.equal(new Set(order.map(([, event]) => event)).size, 3);
  assert.ok(order.every(([, , receivedOptions]) => receivedOptions === options));
});

test("CompositeTransport gives all destinations the event as it was emitted", async () => {
  const event = makeEvent();
  const received = [];
  const destination = { async emit(value) { received.push([value.eventType, value.job.name]); } };
  const pending = new CompositeTransport([destination, destination]).emit(event);
  event.eventType = "COMPLETE";
  event.job.name = "later";
  await pending;
  assert.deepEqual(received, [["START", "job"], ["START", "job"]]);
});

test("CompositeTransport isolates destination edits and serializes the caller's event once", async () => {
  const original = makeEvent({ inputs: [{ namespace: "warehouse", name: "orders" }] });
  let serializations = 0;
  const event = { ...original, toJSON() { serializations++; return original; } };
  const deliveries = [];
  const destination = {
    async emit(value) {
      deliveries.push([value.eventType, value.job.name, value.inputs[0].name]);
      value.eventType = "COMPLETE";
      value.job.name = "renamed";
      value.inputs[0].name = "redacted";
    },
  };
  await new CompositeTransport([destination, destination]).emit(event);
  assert.equal(serializations, 1);
  assert.deepEqual(deliveries, [["START", "job", "orders"], ["START", "job", "orders"]]);
  assert.deepEqual(original, makeEvent({ inputs: [{ namespace: "warehouse", name: "orders" }] }));
});

test("CompositeTransport stops at a failure and reports destination progress", async () => {
  const failure = new Error("second destination failed");
  const calls = [];
  const composite = new CompositeTransport([
    { async emit() { calls.push(0); } },
    { async emit() { calls.push(1); throw failure; } },
    { async emit() { calls.push(2); } },
  ]);
  await assert.rejects(composite.emit(makeEvent()), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryError);
    assert.equal(error.cause, failure);
    assert.deepEqual(error.progress, {
      unit: "transport",
      total: 3,
      completedIndexes: [0],
      failedIndexes: [1],
    });
    return true;
  });
  assert.deepEqual(calls, [0, 1]);
});

test("CompositeTransport wraps timeouts with delivery progress", async () => {
  const composite = new CompositeTransport([
    { async emit() {} },
    { async emit() { throw new OpenLineageTimeoutError(50); } },
  ]);
  await assert.rejects(composite.emit(makeEvent()), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryTimeoutError);
    assert.equal(error.timeoutMs, 50);
    assert.deepEqual(error.progress.completedIndexes, [0]);
    assert.deepEqual(error.progress.failedIndexes, [1]);
    return true;
  });
});

test("CompositeTransport attempts every destination and aggregates failures when requested", async () => {
  const attempts = [];
  const firstFailure = new Error("first failed");
  const thirdFailure = new Error("third failed");
  const composite = new CompositeTransport([
    { async emit() { attempts.push(0); throw firstFailure; } },
    { async emit() { attempts.push(1); } },
    { async emit() { attempts.push(2); throw thirdFailure; } },
  ], { continueOnFailure: true });
  await assert.rejects(composite.emit(makeEvent()), (error) => {
    assert.ok(error instanceof OpenLineageAggregateDeliveryError);
    assert.deepEqual(error.errors, [firstFailure, thirdFailure]);
    assert.deepEqual(error.progress, {
      unit: "transport",
      total: 3,
      completedIndexes: [1],
      failedIndexes: [0, 2],
    });
    return true;
  });
  assert.deepEqual(attempts, [0, 1, 2]);
});

test("CompositeTransport reports pre-dispatch and in-flight cancellation", async () => {
  const controller = new AbortController();
  controller.abort("cancel before fanout");
  let calls = 0;
  const composite = new CompositeTransport([{ async emit() { calls += 1; } }]);
  await assert.rejects(composite.emit(makeEvent(), { signal: controller.signal }), OpenLineageAbortError);
  assert.equal(calls, 0);

  const controller2 = new AbortController();
  const stopped = new CompositeTransport([
    { async emit() { controller2.abort("cancel after first"); throw new Error("interrupted"); } },
    { async emit() { calls += 1; } },
  ]);
  await assert.rejects(stopped.emit(makeEvent(), { signal: controller2.signal }), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryAbortError);
    assert.deepEqual(error.progress.completedIndexes, []);
    assert.deepEqual(error.progress.failedIndexes, [0]);
    return true;
  });
  assert.equal(calls, 0);
});

test("CompositeTransport closes all destinations and aggregates close failures", async () => {
  const closed = [];
  const composite = new CompositeTransport([
    { async emit() {}, async close() { closed.push(0); } },
    { async emit() {}, async close() { closed.push(1); } },
    { async emit() {} },
  ]);
  await composite.close();
  assert.deepEqual(closed, [0, 1]);

  const failure = new Error("close failed");
  const failing = new CompositeTransport([
    { async emit() {}, async close() { throw failure; } },
    { async emit() {}, async close() {} },
  ]);
  await assert.rejects(failing.close(), (error) => {
    assert.ok(error instanceof AggregateError);
    assert.deepEqual(error.errors, [failure]);
    return true;
  });
});
