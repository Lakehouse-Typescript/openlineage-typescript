// Run `npm run demo` from the repository root.

import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createRunEvent, createRunId } from "openlineage";
import { SqliteOutbox } from "openlineage/sqlite";

const directory = await mkdtemp(join(tmpdir(), "lineage-outbox-"));
const path = join(directory, "jobs.db");
let db = new DatabaseSync(path);
const receiver = new DatabaseSync(join(directory, "receiver.db"));
try {
  let outbox = new SqliteOutbox(db);
  db.exec("CREATE TABLE jobs(run TEXT PRIMARY KEY, rows INTEGER)");
  receiver.exec("CREATE TABLE events(payload TEXT PRIMARY KEY)");
  const runId = createRunId();
  const event = eventType => createRunEvent({
    eventType, producer: "https://example.org/orders", run: { runId },
    job: { namespace: "warehouse", name: "orders" },
  });

  db.exec("BEGIN");
  try {
    db.prepare("INSERT INTO jobs VALUES (?, ?)").run(runId, 42);
    outbox.enqueue([event("START"), event("COMPLETE")], ["catalog", "audit"]);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  // Model a receiver that deduplicates exact replays of the stored payload.
  const attempts = [];
  const catalog = {
    async emit(value) {
      attempts.push(value.eventType);
      receiver.prepare("INSERT OR IGNORE INTO events VALUES (?)").run(JSON.stringify(value));
      if (attempts.length === 2) throw new Error("Acknowledgement lost");
    },
  };
  const audited = [];
  const audit = { async emit(value) { audited.push(value.eventType); } };
  await assert.rejects(outbox.flush("catalog", catalog), /Acknowledgement lost/);
  await outbox.flush("audit", audit);
  db.close();

  db = new DatabaseSync(path);
  outbox = new SqliteOutbox(db);
  assert.deepEqual([...outbox.pending()], [["catalog", 1]]);
  await outbox.flush("catalog", catalog);
  assert.deepEqual(attempts, ["START", "COMPLETE", "COMPLETE"]);
  assert.deepEqual(audited, ["START", "COMPLETE"]);
  assert.equal(outbox.pending().size, 0);
  const delivered = receiver.prepare("SELECT payload FROM events ORDER BY rowid").all().map(row => JSON.parse(row.payload));
  assert.deepEqual(delivered.map(e => [e.run.runId, e.eventType]), [[runId, "START"], [runId, "COMPLETE"]]);
  console.log("Three catalog attempts, two stored events, two audit writes, zero pending.");
} finally {
  db.close();
  receiver.close();
  await rm(directory, { recursive: true, force: true });
}
