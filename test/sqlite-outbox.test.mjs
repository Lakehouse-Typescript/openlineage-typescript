import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import {
  createDatasetEvent,
  createJobEvent,
  OpenLineageAbortError,
  OpenLineageClient,
  OpenLineageTransportError,
  OpenLineageValidationError,
} from "openlineage";
import { SqliteOutbox } from "openlineage/sqlite";
import { deferred, makeEvent } from "../test-support/events.mjs";

function database(t, path = ":memory:") {
  const db = new DatabaseSync(path);
  t.after(() => db.close());
  return db;
}

function databasePath(t) {
  const directory = mkdtempSync(join(tmpdir(), "openlineage-test-"));
  t.after(() => rmSync(directory, { force: true, recursive: true }));
  return join(directory, "jobs.sqlite");
}

const collector = events => ({ async emit(event) { events.push(event); } });
const lifecycle = () => [makeEvent(), makeEvent({ eventType: "COMPLETE" })];

test("the job and all destinations share a transaction, and flush cannot leak uncommitted events", async t => {
  const db = database(t);
  const queue = new SqliteOutbox(db);
  const sent = [];
  db.exec("CREATE TABLE jobs(id INTEGER); BEGIN; INSERT INTO jobs VALUES (1)");
  queue.enqueue(lifecycle(), ["audit", "catalog"]);
  await assert.rejects(queue.flush("audit", collector(sent)), /transaction/i);
  assert.deepEqual(sent, []);
  assert.deepEqual([...queue.pending()], [["audit", 2], ["catalog", 2]]);
  db.exec("ROLLBACK");
  assert.equal(queue.pending().size, 0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM jobs").get().n, 0);
});

test("invalid payloads and database errors leave no partially queued batch", t => {
  const db = database(t);
  const queue = new SqliteOutbox(db);
  const bad = { ...makeEvent(), toJSON: () => ({}) };
  assert.throws(() => queue.enqueue([makeEvent(), bad], ["a", "b"]), OpenLineageValidationError);
  const cycle = makeEvent();
  cycle.self = cycle;
  assert.throws(() => queue.enqueue([makeEvent(), cycle], ["a"]), OpenLineageTransportError);
  db.exec(`CREATE TRIGGER refuse BEFORE INSERT ON openlineage_outbox
    WHEN NEW.destination = 'b' BEGIN SELECT RAISE(ABORT, 'write rejected'); END`);
  assert.throws(() => queue.enqueue(lifecycle(), ["a", "b"]), /write rejected/);
  assert.equal(queue.pending().size, 0);
});

test("an interrupted catalog resumes from its first unconfirmed event after reopen", async t => {
  const path = databasePath(t);
  const db = new DatabaseSync(path);
  const events = lifecycle();
  const original = structuredClone(events);
  const audit = [];
  const catalog = [];
  try {
    const queue = new SqliteOutbox(db);
    db.exec("BEGIN");
    queue.enqueue(events, ["catalog", "audit"]);
    db.exec("COMMIT");
    events[0].job.name = "mutated after enqueue";
    const lost = new Error("lost acknowledgement");
    await assert.rejects(queue.flush("catalog", {
      async emit(event) {
        catalog.push(event);
        if (event.eventType === "COMPLETE") throw lost;
      },
    }), error => error === lost);
    assert.deepEqual(await queue.flush("audit", collector(audit)), { delivered: 2, busy: false });
    assert.deepEqual([...queue.pending()], [["catalog", 1]]);
  } finally {
    db.close();
  }
  const reopened = new SqliteOutbox(database(t, path));
  assert.equal((await reopened.flush("audit", collector(audit))).delivered, 0);
  assert.equal((await reopened.flush("catalog", collector(catalog))).delivered, 1);
  assert.deepEqual(audit, original);
  assert.deepEqual(catalog, [...original, original[1]]);
  assert.equal(reopened.pending().size, 0);
});

test("the transport buffers single and batch emits, and flush respects its limit and FIFO order", async t => {
  const queue = new SqliteOutbox(database(t));
  const names = ["warehouse 🚚"];
  const client = new OpenLineageClient({ transport: queue.transport(names) });
  names[0] = "other";
  const { producer, job } = makeEvent();
  const events = [createJobEvent({ producer, job }), createDatasetEvent({ producer, dataset: job }), ...lifecycle()];
  await client.emit(events[0]);
  await client.emitBatch(events.slice(1));
  await client.close();
  const received = [];
  const destination = { ...collector(received), async emitBatch() { assert.fail("requires per-event acknowledgement"); } };
  assert.deepEqual([...queue.pending()], [["warehouse 🚚", 4]]);
  assert.equal((await queue.flush("warehouse 🚚", destination, { limit: 2 })).delivered, 2);
  assert.deepEqual(received, events.slice(0, 2));
  assert.equal((await queue.flush("warehouse 🚚", destination)).delivered, 2);
  assert.deepEqual(received, events);
});

test("the outbox respects caller-owned SQLite connections that default to arrays and bigints", async t => {
  const db = new DatabaseSync(":memory:", { returnArrays: true, readBigInts: true });
  t.after(() => db.close());
  const before = db.prepare("SELECT 1 AS n").get();
  const queue = new SqliteOutbox(db);
  queue.enqueue(lifecycle(), ["a"]);
  assert.deepEqual([...queue.pending()], [["a", 2]]);
  const received = [];
  assert.equal((await queue.flush("a", collector(received))).delivered, 2);
  assert.deepEqual(received, lifecycle());
  assert.deepEqual(db.prepare("SELECT 1 AS n").get(), before);
});

test("rejects ambiguous destinations and invalid flush settings before changing the queue", async t => {
  const queue = new SqliteOutbox(database(t));
  for (const names of [[], [" "], ["a", "a"], ["x\0y"], ["\ud800"], ["ok", 5], "abc"]) {
    assert.throws(() => queue.enqueue(makeEvent(), names), TypeError);
  }
  queue.enqueue([], ["a"]);
  assert.equal(queue.pending().size, 0);
  queue.enqueue(makeEvent(), ["a"]);
  for (const value of [0, -1, 1.2, NaN, Infinity, 2 ** 53]) {
    await assert.rejects(queue.flush("a", collector([]), { limit: value }), RangeError);
    await assert.rejects(queue.flush("a", collector([]), { leaseMs: value }), RangeError);
  }
  await assert.rejects(queue.flush("a", {}), TypeError);
  assert.deepEqual([...queue.pending()], [["a", 1]]);
});

test("a second connection cannot skip a claimed head, but can enqueue and flush another destination", async t => {
  const path = databasePath(t);
  const first = new SqliteOutbox(database(t, path));
  const second = new SqliteOutbox(database(t, path));
  first.enqueue(lifecycle(), ["catalog", "audit"]);
  const gate = deferred();
  const blocked = first.flush("catalog", { async emit() { await gate.promise; } }, { limit: 1 });
  const sent = [];
  try {
    second.enqueue(makeEvent({ eventType: "OTHER" }), ["catalog"]);
    assert.deepEqual(await second.flush("catalog", collector(sent)), { delivered: 0, busy: true });
    assert.deepEqual(sent, []);
    assert.equal((await second.flush("audit", collector(sent))).delivered, 2);
    assert.deepEqual(sent, lifecycle());
  } finally {
    gate.resolve();
    await blocked;
  }
  const remaining = [];
  await second.flush("catalog", collector(remaining));
  assert.deepEqual(remaining.map(e => e.eventType), ["COMPLETE", "OTHER"]);
});

test("an expired worker can neither acknowledge nor release a replacement worker's lease", async t => {
  let now = 10_000;
  t.mock.method(Date, "now", () => now);
  const queue = new SqliteOutbox(database(t));
  for (const fails of [true, false]) {
    queue.enqueue(makeEvent(), ["a"]);
    const old = deferred();
    const current = deferred();
    const oldFlush = queue.flush("a", { emit: () => old.promise }, { leaseMs: 20 });
    now += 20;
    const currentFlush = queue.flush("a", { emit: () => current.promise });
    if (fails) old.reject(new Error("offline"));
    else old.resolve();
    await assert.rejects(oldFlush, fails ? /offline/ : /lease lost/);
    assert.deepEqual(await queue.flush("a", collector([])), { delivered: 0, busy: true });
    current.resolve();
    assert.equal((await currentFlush).delivered, 1);
    assert.equal(queue.pending().size, 0);
  }
});

test("a process exit during emit leaves the event recoverable after lease expiry", async t => {
  const path = databasePath(t);
  const queue = new SqliteOutbox(database(t, path));
  queue.enqueue(lifecycle(), ["a"]);
  const crash = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { DatabaseSync } from "node:sqlite";
    import { SqliteOutbox } from "openlineage/sqlite";
    const outbox = new SqliteOutbox(new DatabaseSync(process.argv[1]));
    Date.now = () => 10000;
    await outbox.flush("a", { async emit() { process.exit(42); } }, { leaseMs: 500 });
  `, path], { cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 30_000 });
  assert.equal(crash.status, 42, crash.stderr);
  let now = 10_499;
  t.mock.method(Date, "now", () => now);
  const received = [];
  assert.equal((await queue.flush("a", collector(received))).busy, true);
  now++;
  assert.equal((await queue.flush("a", collector(received))).delivered, 2);
  assert.deepEqual(received, lifecycle());
});

test("cancellation between events acknowledges only the completed delivery", async t => {
  const queue = new SqliteOutbox(database(t));
  const controller = new AbortController();
  queue.enqueue(lifecycle(), ["a"]);
  await assert.rejects(queue.flush("a", {
    async emit() { controller.abort("stop after this event"); },
  }, { signal: controller.signal }), OpenLineageAbortError);
  const sent = [];
  await queue.flush("a", collector(sent));
  assert.deepEqual(sent, [lifecycle()[1]]);
});

test("cancellation immediately releases an interrupted claim", async t => {
  const queue = new SqliteOutbox(database(t));
  const stopped = AbortSignal.abort("stopped");
  await assert.rejects(queue.transport(["a"]).emit(makeEvent(), { signal: stopped }), OpenLineageAbortError);
  queue.enqueue(lifecycle(), ["a"]);
  await assert.rejects(queue.flush("a", collector([]), { signal: stopped }), OpenLineageAbortError);
  const controller = new AbortController();
  const sent = [];
  await assert.rejects(queue.flush("a", {
    async emit(event, { signal }) {
      assert.equal(signal, controller.signal);
      sent.push(event);
      if (sent.length === 2) {
        controller.abort("cancelled");
        throw new Error("transport stopped");
      }
    },
  }, { signal: controller.signal }), OpenLineageAbortError);
  assert.deepEqual(sent, lifecycle());
  assert.equal(queue.pending().get("a"), 1);
  assert.equal((await queue.flush("a", collector([]))).delivered, 1);
});
