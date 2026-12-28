import assert from "node:assert/strict";
import { test } from "node:test";
import { ConsoleTransport } from "../dist/console-transport.js";
import {
  OpenLineageAbortError,
  OpenLineageDeliveryAbortError,
  OpenLineageDeliveryError,
  OpenLineageDeliveryTimeoutError,
  OpenLineageTimeoutError,
  OpenLineageTransportError,
} from "../dist/transport.js";
import { makeEvent } from "../test-support/events.mjs";

test("ConsoleTransport requires and awaits writer callbacks", async () => {
  assert.throws(() => new ConsoleTransport(null), /writer function/);

  const lines = [];
  const options = { signal: new AbortController().signal };
  const transport = new ConsoleTransport((line, receivedOptions) => {
    lines.push([line, receivedOptions]);
  });
  await transport.emit(makeEvent(), options);
  assert.equal(lines.length, 1);
  assert.deepEqual(JSON.parse(lines[0][0]), makeEvent());
  assert.equal(lines[0][1], options);

  let complete = false;
  const asyncTransport = new ConsoleTransport(async () => {
    await Promise.resolve();
    complete = true;
  });
  await asyncTransport.emit(makeEvent());
  assert.equal(complete, true);
});

test("ConsoleTransport defaults to console.info", async (context) => {
  const lines = [];
  context.mock.method(console, "info", (line) => lines.push(line));
  await new ConsoleTransport().emit(makeEvent());
  assert.equal(lines.length, 1);
  assert.deepEqual(JSON.parse(lines[0]), makeEvent());
});

test("ConsoleTransport reports serialization failures", async () => {
  const transport = new ConsoleTransport(() => assert.fail("writer should not be called"));
  const circular = {};
  circular.self = circular;
  await assert.rejects(transport.emit(circular), OpenLineageTransportError);
  await assert.rejects(transport.emit(undefined), /could not be serialized/);
});

test("ConsoleTransport stops on an already aborted signal", async () => {
  const controller = new AbortController();
  controller.abort("cancelled");
  let calls = 0;
  const transport = new ConsoleTransport(() => { calls += 1; });
  await assert.rejects(transport.emit(makeEvent(), { signal: controller.signal }), OpenLineageAbortError);
  assert.equal(calls, 0);
});

test("ConsoleTransport batches sequentially and exposes progress on failure", async () => {
  const events = [makeEvent(), makeEvent({ eventType: "COMPLETE" }), makeEvent({ eventType: "OTHER" })];
  const lines = [];
  await new ConsoleTransport((line) => lines.push(line)).emitBatch(events);
  assert.deepEqual(lines.map((line) => JSON.parse(line)), events);
  await new ConsoleTransport(() => {}).emitBatch([]);

  const failure = new Error("writer failed");
  let calls = 0;
  const failing = new ConsoleTransport(() => {
    calls += 1;
    if (calls === 3) throw failure;
  });
  await assert.rejects(failing.emitBatch(events), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryError);
    assert.equal(error.cause, failure);
    assert.deepEqual(error.progress, {
      unit: "event",
      total: 3,
      completedIndexes: [0, 1],
      failedIndexes: [2],
    });
    return true;
  });
});

test("ConsoleTransport captures all batch lines before the first writer yields", async () => {
  const events = [makeEvent(), makeEvent({ eventType: "COMPLETE" })];
  const expected = structuredClone(events);
  const lines = [];
  const pending = new ConsoleTransport((line) => lines.push(JSON.parse(line))).emitBatch(events);
  events[1].job.name = "later";
  events.length = 0;
  await pending;
  assert.deepEqual(lines, expected);
});

test("ConsoleTransport reports invalid lines before writing a batch", async () => {
  const lines = [];
  const transport = new ConsoleTransport((line) => lines.push(line));
  const invalid = { ...makeEvent(), toJSON: () => ({}) };
  await assert.rejects(transport.emitBatch([makeEvent(), invalid]), {
    name: "OpenLineageDeliveryError",
    progress: { unit: "event", total: 2, completedIndexes: [], failedIndexes: [1] },
  });
  assert.deepEqual(lines, []);
});

test("ConsoleTransport batches preserve timeout and cancellation progress", async () => {
  const events = [makeEvent(), makeEvent({ eventType: "COMPLETE" })];
  const timedOut = new ConsoleTransport(() => { throw new OpenLineageTimeoutError(30); });
  await assert.rejects(timedOut.emitBatch(events), (error) => {
    assert.ok(error instanceof OpenLineageDeliveryTimeoutError);
    assert.equal(error.timeoutMs, 30);
    assert.deepEqual(error.progress.failedIndexes, [0]);
    return true;
  });

  const controller = new AbortController();
  let count = 0;
  const cancelAfterFirst = new ConsoleTransport(() => {
    count += 1;
    if (count === 1) controller.abort("stop after first write");
  });
  await assert.rejects(
    cancelAfterFirst.emitBatch(events, { signal: controller.signal }),
    (error) => {
      assert.ok(error instanceof OpenLineageDeliveryAbortError);
      assert.deepEqual(error.progress.completedIndexes, [0]);
      assert.deepEqual(error.progress.failedIndexes, []);
      return true;
    },
  );

  const controller2 = new AbortController();
  const abortDuringWrite = new ConsoleTransport(() => {
    controller2.abort("write cancelled");
    throw new Error("writer interrupted");
  });
  await assert.rejects(
    abortDuringWrite.emitBatch(events, { signal: controller2.signal }),
    (error) => {
      assert.ok(error instanceof OpenLineageDeliveryAbortError);
      assert.deepEqual(error.progress.failedIndexes, [0]);
      return true;
    },
  );
});
