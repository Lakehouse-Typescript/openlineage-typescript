import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { OpenLineageClient } from "./client.js";
import { capturesOnCall, serializeEvent } from "./serialize-event.js";
import {
  OpenLineageTransportError,
  throwIfAborted,
  type EmitOptions,
  type EventTransport,
} from "./transport.js";
import type { OpenLineageEvent } from "./types.js";

export interface OutboxFlushOptions extends EmitOptions {
  /** Maximum events to deliver in this call. Defaults to 100. */
  limit?: number;
  /** Time before another worker may reclaim an in-flight event. Defaults to 60 seconds. */
  leaseMs?: number;
}

export interface OutboxFlushResult {
  readonly delivered: number;
  /** Another worker holds the oldest remaining event for this destination. */
  readonly busy: boolean;
}

function checkDestination(name: string): void {
  if (typeof name !== "string" || !name.trim() || /[\0\uD800-\uDFFF]/u.test(name)) {
    throw new TypeError("Expected a nonblank destination name without NUL or unpaired surrogates.");
  }
}

function checkDestinations(names: readonly string[]): void {
  if (!Array.isArray(names) || !names.length || new Set(names).size !== names.length) {
    throw new TypeError("Expected a nonempty array of unique outbox destinations.");
  }
  for (const name of names) checkDestination(name);
}

/** A transactional outbox on a caller-owned node:sqlite DatabaseSync connection. */
export class SqliteOutbox {
  private readonly db: DatabaseSync;
  private readonly insert;
  private readonly counts;
  private readonly head;
  private readonly claim;
  private readonly release;
  private readonly acknowledge;

  constructor(db: DatabaseSync) {
    this.db = db;
    db.exec(`
      CREATE TABLE IF NOT EXISTS openlineage_outbox (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        destination TEXT NOT NULL,
        payload TEXT NOT NULL,
        lease TEXT,
        lease_until INTEGER NOT NULL DEFAULT 0
      ) STRICT;
      CREATE INDEX IF NOT EXISTS openlineage_outbox_queue ON openlineage_outbox(destination, id);
    `);
    // One statement joins the caller's transaction and makes the entire fan-out atomic.
    this.insert = db.prepare(`
      INSERT INTO openlineage_outbox (destination, payload)
      SELECT d.value, e.value FROM json_each(?) AS e CROSS JOIN json_each(?) AS d
      ORDER BY e.key
    `);
    this.counts = db.prepare(`
      SELECT destination, count(*) AS pending FROM openlineage_outbox GROUP BY destination ORDER BY destination
    `);
    this.head = db.prepare(`
      SELECT id, payload, lease_until FROM openlineage_outbox
      WHERE destination = ? ORDER BY id LIMIT 1
    `);
    // Override array mode only for our reads. Node 22.15 always returns objects.
    this.counts.setReturnArrays?.(false);
    this.head.setReturnArrays?.(false);
    this.claim = db.prepare("UPDATE openlineage_outbox SET lease = ?, lease_until = ? WHERE id = ?");
    this.release = db.prepare(`
      UPDATE openlineage_outbox SET lease = NULL, lease_until = 0 WHERE id = ? AND lease = ?
    `);
    this.acknowledge = db.prepare("DELETE FROM openlineage_outbox WHERE id = ? AND lease = ?");
  }

  /** Synchronously save one event or a batch for every named destination. */
  enqueue(events: OpenLineageEvent | readonly OpenLineageEvent[], destinations: readonly string[]): void {
    checkDestinations(destinations);
    const names = JSON.stringify([...destinations]);
    const batch = Array.isArray(events) ? events : [events];
    if (!batch.length) return;
    const payloads = Array.from(batch, serializeEvent);
    this.insert.run(JSON.stringify(payloads), names);
  }

  /** Accept client emits into SQLite. Remote delivery is always explicit via flush. */
  transport(destinations: readonly string[]): EventTransport {
    checkDestinations(destinations);
    const names = [...destinations];
    const save = async (events: OpenLineageEvent | readonly OpenLineageEvent[], options?: EmitOptions) => {
      throwIfAborted(options?.signal);
      this.enqueue(events, names);
    };
    capturesOnCall.add(save);
    return { emit: save, emitBatch: save };
  }

  /** Counts include in-flight events and omit empty destinations. */
  pending(): ReadonlyMap<string, number> {
    return new Map(this.counts.all().map(row => [String(row.destination), Number(row.pending)]));
  }

  // BEGIN also rejects a flush inside an uncommitted application transaction on
  // Node 22.15, which lacks DatabaseSync.isTransaction. Never hold this lock over I/O.
  private write<T>(operation: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = operation();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  /** Deliver oldest first. Each successful emit is acknowledged before the next starts. */
  async flush(
    destination: string,
    transport: EventTransport,
    options: OutboxFlushOptions = {},
  ): Promise<OutboxFlushResult> {
    checkDestination(destination);
    const { limit = 100, leaseMs = 60_000, signal } = options;
    if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError("limit must be a positive integer.");
    if (!Number.isSafeInteger(leaseMs) || leaseMs < 1 || !Number.isSafeInteger(Date.now() + leaseMs)) {
      throw new RangeError("leaseMs must be a positive integer with a safe expiration time.");
    }
    const client = new OpenLineageClient({ transport });
    const lease = randomUUID();
    let delivered = 0;
    while (delivered < limit) {
      throwIfAborted(signal);
      const item = this.write(() => {
        const row = this.head.get(destination);
        if (!row) return undefined;
        const now = Date.now();
        if (Number(row.lease_until) > now) return "busy";
        const id = row.id as number | bigint;
        this.claim.run(lease, now + leaseMs, id);
        return { id, payload: row.payload as string };
      });
      if (!item || item === "busy") return { delivered, busy: item === "busy" };

      try {
        await client.emit(JSON.parse(item.payload), signal ? { signal } : undefined);
      } catch (error) {
        this.write(() => this.release.run(item.id, lease));
        throw error;
      }
      // A timed-out worker must never delete a newer worker's claim.
      const result = this.write(() => this.acknowledge.run(item.id, lease));
      if (!result.changes) {
        throw new OpenLineageTransportError("Outbox lease lost before acknowledgement.");
      }
      delivered++;
    }
    return { delivered, busy: false };
  }
}
