import assert from "node:assert/strict";
import { test } from "node:test";
import { OpenLineageClient } from "../dist/client.js";
import { ConsoleTransport } from "../dist/console-transport.js";
import { OpenLineageValidationError } from "../dist/validation.js";
import {
  OpenLineageAbortError,
  OpenLineageAggregateDeliveryError,
  OpenLineageDeliveryAbortError,
  OpenLineageDeliveryError,
  OpenLineageDeliveryTimeoutError,
  OpenLineageTimeoutError,
} from "../dist/transport.js";
import { deferred, makeEvent } from "../test-support/events.mjs";

test("client requires an event transport", () => {
  assert.throws(() => new OpenLineageClient(), TypeError);
  assert.throws(() => new OpenLineageClient({ transport: {} }), /emit method/);
  assert.throws(() => new OpenLineageClient({ transport: null }), /emit method/);
});

test("client emit forwards the event and options and propagates delivery errors", async () => {
  const event = makeEvent();
  const options = { signal: new AbortController().signal };
  let received;
  const client = new OpenLineageClient({
    transport: {
      async emit(value, callOptions) {
        received = [value, callOptions];
      },
    },
  });
  await client.emit(event, options);
  assert.deepEqual(received, [event, options]);

  const failure = new Error("write failed");
  const rejecting = new OpenLineageClient({
    transport: { async emit() { throw failure; } },
  });
  await assert.rejects(rejecting.emit(event), (error) => error === failure);
});

test("client emit stops before transport when already aborted", async () => {
  const controller = new AbortController();
  controller.abort("cancel before emit");
  let calls = 0;
  const client = new OpenLineageClient({
    transport: { async emit() { calls += 1; } },
  });
  await assert.rejects(client.emit(makeEvent(), { signal: controller.signal }), {
    name: "OpenLineageAbortError",
    message: "cancel before emit",
  });
  assert.equal(calls, 0);
});

test("single and native batch delivery capture nested data before the caller reuses it", async () => {
  const ready = deferred();
  const received = [];
  const client = new OpenLineageClient({
    transport: {
      async emit(event) {
        await ready.promise;
        received.push(event);
      },
      async emitBatch(events) {
        await ready.promise;
        received.push(...events);
      },
    },
  });
  const event = makeEvent({ inputs: [{ namespace: "warehouse", name: "orders" }] });
  const events = [event, makeEvent({ eventType: "COMPLETE" })];
  const expected = structuredClone([event, ...events]);
  const pending = [client.emit(event), client.emitBatch(events)];
  event.job.name = "another job";
  event.eventType = "COMPLETE";
  event.inputs[0].name = "customers";
  events.length = 0;
  ready.resolve();
  await Promise.all(pending);
  assert.deepEqual(received, expected);
  received[0].job.name = "changed by destination";
  assert.equal(received[1].job.name, expected[1].job.name);
  assert.equal(event.job.name, "another job");
});

test("custom transport methods receive validated JSON, including overrides of built-in methods", async () => {
  const received = [];
  class DeferredConsole extends ConsoleTransport {
    async emit(event) {
      await Promise.resolve();
      received.push(event);
    }
    async emitBatch(events) {
      await Promise.resolve();
      received.push(...events);
    }
  }
  const client = new OpenLineageClient({ transport: new DeferredConsole() });
  const invalid = { ...makeEvent(), toJSON: () => ({}) };
  await assert.rejects(client.emit(invalid), OpenLineageValidationError);
  await assert.rejects(client.emitBatch([makeEvent(), invalid]), OpenLineageValidationError);
  const batch = [makeEvent()];
  batch.toJSON = () => [];
  await assert.rejects(client.emitBatch(batch), /Invalid OpenLineage batch/);
  const wire = makeEvent({ eventType: "COMPLETE" });
  const event = { ...makeEvent(), toJSON: () => wire };
  await client.emit(event);
  await client.emitBatch([event]);
  assert.deepEqual(received, [wire, wire]);
});

test("cancelling while capturing JSON stops custom delivery", async () => {
  let calls = 0;
  const client = new OpenLineageClient({
    transport: {
      async emit() { calls++; },
      async emitBatch() { calls++; },
    },
  });
  for (const batch of [true, false]) {
    const controller = new AbortController();
    const event = {
      ...makeEvent(),
      toJSON() {
        controller.abort("cancelled while capturing");
        return makeEvent();
      },
    };
    const options = { signal: controller.signal };
    await assert.rejects(batch ? client.emitBatch([event], options) : client.emit(event, options), {
      name: "OpenLineageAbortError",
      message: "cancelled while capturing",
    });
  }
  assert.equal(calls, 0);
});

test("client emit converts an in-flight failure after cancellation to an abort error", async () => {
  const controller = new AbortController();
  const failure = new Error("transport stopped");
  const client = new OpenLineageClient({
    transport: {
      async emit() {
        controller.abort("cancelled in flight");
        throw failure;
      },
    },
  });
  await assert.rejects(client.emit(makeEvent(), { signal: controller.signal }), (error) => {
    assert.ok(error instanceof OpenLineageAbortError);
    assert.equal(error.message, "cancelled in flight");
    assert.equal(error.cause, failure);
    return true;
  });
});

test("client emit preserves transport abort and timeout errors", async () => {
  const event = makeEvent();
  for (const failure of [new OpenLineageAbortError("transport abort"), new OpenLineageTimeoutError(10)]) {
    const controller = new AbortController();
    const client = new OpenLineageClient({
      transport: {
        async emit() {
          controller.abort("also cancelled");
          throw failure;
        },
      },
    });
    await assert.rejects(client.emit(event, { signal: controller.signal }), (error) => error === failure);
  }
});

test("client emit preserves progress when cancellation races with a delivery error", async () => {
  const controller = new AbortController();
  const progress = { unit: "event", total: 2, completedIndexes: [0], failedIndexes: [1] };
  const failure = new OpenLineageDeliveryError("delivery failed", progress);
  const client = new OpenLineageClient({
    transport: {
      async emit() {
        controller.abort("cancelled");
        throw failure;
      },
    },
  });
  await assert.rejects(client.emit(makeEvent(), { signal: controller.signal }), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryAbortError);
    assert.deepEqual(error.progress, progress);
    assert.equal(error.cause, failure);
    return true;
  });
});

test("client preserves aggregate destination progress when cancellation races with emit", async () => {
  const controller = new AbortController();
  const progress = { unit: "transport", total: 2, completedIndexes: [0], failedIndexes: [1] };
  const failure = new OpenLineageAggregateDeliveryError([new Error("destination failed")], "aggregate", progress);
  const client = new OpenLineageClient({
    transport: {
      async emit() {
        controller.abort("cancelled during aggregate delivery");
        throw failure;
      },
    },
  });
  await assert.rejects(client.emit(makeEvent(), { signal: controller.signal }), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryAbortError);
    assert.deepEqual(error.progress, progress);
    assert.equal(error.cause, failure);
    return true;
  });
});

test("client emitBatch treats empty batches as a no-op", async () => {
  const controller = new AbortController();
  controller.abort("empty batches do not dispatch");
  const client = new OpenLineageClient({ transport: { async emit() { assert.fail("not called"); } } });
  assert.equal(await client.emitBatch([], { signal: controller.signal }), undefined);
});

test("client uses native batch support and returns its response", async () => {
  const events = [makeEvent(), makeEvent({ eventType: "COMPLETE" })];
  const response = { status: "success", summary: { received: 2, successful: 2, failed: 0 } };
  const options = { signal: new AbortController().signal };
  let received;
  const client = new OpenLineageClient({
    transport: {
      async emit() { assert.fail("native batch should be used"); },
      async emitBatch(values, callOptions) {
        received = [values, callOptions];
        return response;
      },
    },
  });
  assert.equal(await client.emitBatch(events, options), response);
  assert.deepEqual(received, [events, options]);

  const noResponse = new OpenLineageClient({
    transport: { async emit() {}, async emitBatch() {} },
  });
  assert.equal(await noResponse.emitBatch(events), undefined);
});

test("client native batch propagates failures and normalizes cancellation", async () => {
  const events = [makeEvent()];
  const failure = new Error("batch failed");
  const rejecting = new OpenLineageClient({
    transport: { async emit() {}, async emitBatch() { throw failure; } },
  });
  await assert.rejects(rejecting.emitBatch(events), (error) => error === failure);

  const controller = new AbortController();
  const cancellationFailure = new Error("network interrupted");
  const cancelled = new OpenLineageClient({
    transport: {
      async emit() {},
      async emitBatch() {
        controller.abort("batch cancelled");
        throw cancellationFailure;
      },
    },
  });
  await assert.rejects(cancelled.emitBatch(events, { signal: controller.signal }), (error) => {
    assert.ok(error instanceof OpenLineageAbortError);
    assert.equal(error.message, "batch cancelled");
    assert.equal(error.cause, cancellationFailure);
    return true;
  });

  const controller2 = new AbortController();
  const preserved = new OpenLineageAbortError("already aborted");
  const cancelledWithAbortError = new OpenLineageClient({
    transport: {
      async emit() {},
      async emitBatch() {
        controller2.abort("caller signal");
        throw preserved;
      },
    },
  });
  await assert.rejects(
    cancelledWithAbortError.emitBatch(events, { signal: controller2.signal }),
    (error) => error === preserved,
  );

  const controller3 = new AbortController();
  const progress = { unit: "transport", total: 2, completedIndexes: [0], failedIndexes: [1] };
  const aggregate = new OpenLineageAggregateDeliveryError([failure], "aggregate failure", progress);
  const cancelledAggregate = new OpenLineageClient({
    transport: {
      async emit() {},
      async emitBatch() {
        controller3.abort("batch aggregate cancelled");
        throw aggregate;
      },
    },
  });
  await assert.rejects(cancelledAggregate.emitBatch(events, { signal: controller3.signal }), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryAbortError);
    assert.deepEqual(error.progress, progress);
    assert.equal(error.cause, aggregate);
    return true;
  });
});

test("client fallback emits batch items in order and reports partial failures", async () => {
  const events = [makeEvent(), makeEvent({ eventType: "RUNNING" }), makeEvent({ eventType: "COMPLETE" })];
  const received = [];
  const client = new OpenLineageClient({
    transport: { async emit(event) { received.push(event); } },
  });
  assert.equal(await client.emitBatch(events), undefined);
  assert.deepEqual(received, events);

  const failure = new Error("third event failed");
  let calls = 0;
  const failingClient = new OpenLineageClient({
    transport: {
      async emit() {
        calls += 1;
        if (calls === 3) throw failure;
      },
    },
  });
  await assert.rejects(failingClient.emitBatch(events), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryError);
    assert.deepEqual(error.progress, {
      unit: "event",
      total: 3,
      completedIndexes: [0, 1],
      failedIndexes: [2],
    });
    assert.equal(error.cause, failure);
    return true;
  });
});

test("client fallback keeps the original batch and progress across asynchronous writes", async () => {
  const events = [makeEvent(), makeEvent({ eventType: "COMPLETE" })];
  const expected = structuredClone(events);
  const received = [];
  const client = new OpenLineageClient({
    transport: { async emit(event) {
      received.push(event);
      if (received.length === 2) throw new Error("second write failed");
    } },
  });
  const pending = client.emitBatch(events);
  events[1].job.name = "later";
  events.length = 0;
  await assert.rejects(pending, {
    progress: { unit: "event", total: 2, completedIndexes: [0], failedIndexes: [1] },
  });
  assert.deepEqual(received, expected);
});

test("client fallback enriches timeout and cancellation errors with progress", async () => {
  const events = [makeEvent(), makeEvent({ eventType: "COMPLETE" })];
  const timedOut = new OpenLineageClient({
    transport: {
      async emit(_event, _options) {
        if (arguments.length > 0) throw new OpenLineageTimeoutError(22);
      },
    },
  });
  await assert.rejects(timedOut.emitBatch(events), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryTimeoutError);
    assert.equal(error.timeoutMs, 22);
    assert.deepEqual(error.progress.failedIndexes, [0]);
    return true;
  });

  const controller = new AbortController();
  let calls = 0;
  const cancelled = new OpenLineageClient({
    transport: {
      async emit() {
        calls += 1;
        if (calls === 1) return;
        controller.abort("stop after first");
        throw new Error("cancelled request");
      },
    },
  });
  await assert.rejects(cancelled.emitBatch(events, { signal: controller.signal }), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryAbortError);
    assert.deepEqual(error.progress, {
      unit: "event",
      total: 2,
      completedIndexes: [0],
      failedIndexes: [1],
    });
    return true;
  });

  const beforeSecond = new AbortController();
  let first = true;
  const abortBetween = new OpenLineageClient({
    transport: {
      async emit() {
        if (first) {
          first = false;
          beforeSecond.abort("between events");
        }
      },
    },
  });
  await assert.rejects(abortBetween.emitBatch(events, { signal: beforeSecond.signal }), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryAbortError);
    assert.deepEqual(error.progress.completedIndexes, [0]);
    assert.deepEqual(error.progress.failedIndexes, []);
    return true;
  });
});

test("client close waits for transport cleanup", async () => {
  let closed = false;
  const client = new OpenLineageClient({
    transport: { async emit() {}, async close() { closed = true; } },
  });
  await client.close();
  assert.equal(closed, true);
  await new OpenLineageClient({ transport: { async emit() {} } }).close();
});
