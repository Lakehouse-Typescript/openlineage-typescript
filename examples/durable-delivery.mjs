import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createRunEvent, createRunId, OpenLineageClient, OpenLineageDeliveryError } from "../dist/index.js";

const directory = await mkdtemp(join(tmpdir(), "lineage-outbox-"));
const path = join(directory, "jobs.db");
let db = new DatabaseSync(path);
const receiver = new DatabaseSync(join(directory, "receiver.db"));
try {
  db.exec("CREATE TABLE jobs(run TEXT PRIMARY KEY, rows INTEGER); CREATE TABLE outbox(id INTEGER PRIMARY KEY, payload TEXT)");
  receiver.exec("CREATE TABLE events(payload TEXT PRIMARY KEY)");
  const runId = createRunId();
  const event = eventType => createRunEvent({
    eventType, producer: "https://example.org/orders", run: { runId },
    job: { namespace: "warehouse", name: "orders" },
  });
  db.exec("BEGIN");
  db.prepare("INSERT INTO jobs VALUES (?, ?)").run(runId, 42);
  const enqueue = db.prepare("INSERT INTO outbox(payload) VALUES (?)");
  for (const type of ["START", "COMPLETE"]) enqueue.run(JSON.stringify(event(type)));
  db.exec("COMMIT");

  // Model a receiver that deduplicates exact replays of the stored payload.
  const attempts = [];
  const client = new OpenLineageClient({ transport: {
    async emit(value) {
      attempts.push(value.eventType);
      receiver.prepare("INSERT OR IGNORE INTO events VALUES (?)").run(JSON.stringify(value));
      if (attempts.length === 2) throw new Error("Acknowledgement lost");
    },
  } });
  async function flush() {
    const batch = db.prepare("SELECT * FROM outbox ORDER BY id LIMIT 50").all();
    const acknowledge = db.prepare("DELETE FROM outbox WHERE id = ?");
    try {
      await client.emitBatch(batch.map(row => JSON.parse(row.payload)));
    } catch (error) {
      if (error instanceof OpenLineageDeliveryError && error.progress.unit === "event") {
        for (const i of error.progress.completedIndexes) acknowledge.run(batch[i].id);
      }
      throw error;
    }
    for (const row of batch) acknowledge.run(row.id);
  }
  await assert.rejects(flush(), OpenLineageDeliveryError);
  db.close();
  db = new DatabaseSync(path);
  assert.equal(db.prepare("SELECT count(*) AS n FROM outbox").get().n, 1);
  await flush();
  assert.deepEqual(attempts, ["START", "COMPLETE", "COMPLETE"]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM outbox").get().n, 0);
  const delivered = receiver.prepare("SELECT payload FROM events ORDER BY rowid").all().map(row => JSON.parse(row.payload));
  assert.deepEqual(delivered.map(e => [e.run.runId, e.eventType]), [[runId, "START"], [runId, "COMPLETE"]]);
  await client.close();
  console.log("Three delivery attempts, two stored events, zero pending.");
} finally {
  db.close();
  receiver.close();
  await rm(directory, { recursive: true, force: true });
}
