import { createHash } from "node:crypto";
import { createRunEvent, withStandardFacetMetadata } from "./builders.js";
import type { RunEvent } from "./types.js";

export interface DbtRunEventOptions {
  /** URI of the application producing the events. */
  readonly producer: string;
  /** Namespace for jobs named by dbt unique ID. */
  readonly jobNamespace: string;
  /** Warehouse namespace shared by physical inputs and outputs. */
  readonly datasetNamespace: string;
  /** Attach compiled SQL to the job. Defaults to false. */
  readonly includeSql?: boolean;
}

type RecordValue = Record<string, unknown>;

function record(value: unknown, field: string): RecordValue {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError(`Expected an object at ${field}.`);
  }
  return value as RecordValue;
}

function text(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(`Expected a string at ${field}.`);
  return value;
}

function list(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) throw new TypeError(`Expected an array at ${field}.`);
  return value;
}

// UUIDv5 in the URL namespace. Frame the components so punctuation in a
// project name or a namespace cannot merge two different runs.
function runId(namespace: string, invocation: string, id: string): string {
  const bytes = createHash("sha1")
    .update(Buffer.from("6ba7b8119dad11d180b400c04fd430c8", "hex"))
    .update(JSON.stringify(["dbt", namespace, invocation, id]))
    .digest();
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex", 0, 16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function times(result: RecordValue, metadata: RecordValue, id: string): [string, string] {
  let first: string | undefined;
  let last: string | undefined;
  for (const item of list(result.timing ?? [], `${id}.timing`)) {
    const timing = record(item, `${id}.timing[]`);
    const start = timing.started_at == null ? undefined : text(timing.started_at, "started_at");
    const end = timing.completed_at == null ? undefined : text(timing.completed_at, "completed_at");
    if ((start && !Number.isFinite(Date.parse(start))) || (end && !Number.isFinite(Date.parse(end)))
      || (start && end && Date.parse(start) > Date.parse(end))) {
      throw new TypeError(`Invalid timing for ${id}.`);
    }
    if (start && (!first || Date.parse(start) < Date.parse(first))) first = start;
    if (end && (!last || Date.parse(end) > Date.parse(last))) last = end;
  }
  const end = last ?? text(metadata.generated_at, "run_results.metadata.generated_at");
  const start = first ?? text(metadata.invocation_started_at ?? end, "run_results.metadata.invocation_started_at");
  if (Date.parse(start) > Date.parse(end)) throw new TypeError(`Invalid timing for ${id}.`);
  return [start, end];
}

function relation(node: RecordValue, id: string): string {
  const name = node.resource_type === "source" ? node.identifier : node.alias;
  return [node.database, node.schema, text(name ?? node.name, `${id}.name`)]
    .filter((value) => value != null)
    .map((value) => {
      const part = text(value, `${id} relation`);
      return /[."]/.test(part) ? `"${part.replaceAll('"', '""')}"` : part;
    }).join(".");
}

const jobTypes = new Set(["seed", "model", "snapshot"]);

function graph(manifest: RecordValue) {
  const nodes = record(manifest.nodes, "manifest.nodes");
  const sources = record(manifest.sources ?? {}, "manifest.sources");
  const parents = record(manifest.parent_map ?? {}, "manifest.parent_map");
  const cache = new Map<string, readonly string[]>();
  const visiting = new Set<string>();

  function lookup(id: string) {
    const entries = id.startsWith("source.") ? sources : nodes;
    if (!Object.hasOwn(entries, id)) throw new TypeError(`Missing dbt node ${id}.`);
    const node = record(entries[id], id);
    const kind = text(node.resource_type, `${id}.resource_type`);
    if (node.unique_id !== id || !id.startsWith(kind + ".")) throw new TypeError(`Mismatched dbt node ${id}.`);
    if (!jobTypes.has(kind) && kind !== "source") throw new TypeError(`Unexpected dataset dependency ${id}.`);
    const ephemeral = kind === "model" && record(node.config, `${id}.config`).materialized === "ephemeral";
    return { node, ephemeral };
  }

  // A ref can point through several ephemeral models to the same relation.
  // Resolve from the manifest even when only the downstream job was selected.
  function inputs(node: RecordValue, id: string): string[] {
    const depends = record(node.depends_on ?? {}, `${id}.depends_on`);
    const ids = list(depends.nodes ?? parents[id] ?? (node.resource_type === "seed" ? [] : undefined), `${id}.depends_on.nodes`);
    const names = new Set<string>();
    visiting.add(id);
    for (const value of ids) {
      const parent = text(value, `${id}.depends_on.nodes[]`);
      if (visiting.has(parent)) throw new TypeError(`Cyclic dbt dependency at ${parent}.`);
      let resolved = cache.get(parent);
      if (!resolved) {
        const source = lookup(parent);
        resolved = source.ephemeral ? inputs(source.node, parent) : [relation(source.node, parent)];
        cache.set(parent, resolved);
      }
      for (const name of resolved) names.add(name);
    }
    visiting.delete(id);
    return [...names];
  }
  return { lookup, inputs };
}

/**
 * Convert a matching dbt manifest and run results into ordered OpenLineage event pairs.
 * The same invocation, job namespace and unique ID always identify the same run.
 */
export function createDbtRunEvents(
  manifest: unknown,
  runResults: unknown,
  options: DbtRunEventOptions,
): RunEvent[] {
  const project = record(manifest, "manifest");
  const results = record(runResults, "run_results");
  const metadata = record(results.metadata, "run_results.metadata");
  const invocation = text(metadata.invocation_id, "run_results.metadata.invocation_id");
  if (record(project.metadata, "manifest.metadata").invocation_id !== invocation) {
    throw new TypeError("dbt artifacts must have the same invocation_id.");
  }
  const args = record(results.args, "run_results.args");
  const command = text(args.which === "retry" ? args.retry_command : args.which, "run_results command");
  // A successful compile also lists every selected model as a success.
  if (!["build", "run", "seed", "snapshot"].includes(command)) return [];

  const producer = text(options.producer, "producer");
  const jobNamespace = text(options.jobNamespace, "jobNamespace");
  const namespace = text(options.datasetNamespace, "datasetNamespace");
  const { inputs, lookup } = graph(project);
  const events: RunEvent[] = [];
  const seen = new Set<string>();
  for (const item of list(results.results, "run_results.results")) {
    const result = record(item, "run_results.results[]");
    const id = text(result.unique_id, "result.unique_id");
    if (!jobTypes.has(id.split(".", 1)[0]!)) continue;
    const status = text(result.status, `${id}.status`);
    if (status === "skipped" || status === "no-op") continue;
    const { node, ephemeral } = lookup(id);
    if (ephemeral) continue;
    if (seen.has(id)) throw new TypeError(`Duplicate dbt result for ${id}.`);
    seen.add(id);
    const success = status === "success";
    if (!success && !["error", "fail", "partial success"].includes(status)) {
      throw new TypeError(`Unexpected dbt result status for ${id}.`);
    }
    const [start, end] = times(result, metadata, id);
    const code = result.compiled_code ?? node.compiled_code;
    const sql = options.includeSql === true && node.resource_type !== "seed" && (node.language ?? "sql") === "sql"
      && typeof code === "string" && code.trim()
      ? withStandardFacetMetadata("job", "sql", { query: code }, producer) : undefined;
    const tags = withStandardFacetMetadata("run", "tags", {
      tags: [{ key: "dbt.invocation_id", value: invocation }, { key: "dbt.command", value: command }],
    }, producer);
    const fields = {
      producer,
      job: { namespace: jobNamespace, name: id, ...(sql && { facets: { sql } }) },
      run: { runId: runId(jobNamespace, invocation, id), facets: { tags } },
      inputs: inputs(node, id).map((name) => ({ namespace, name })),
    };
    events.push(
      createRunEvent({ ...fields, eventType: "START", eventTime: start }),
      createRunEvent({
        ...fields,
        eventType: success ? "COMPLETE" : "FAIL",
        eventTime: end,
        outputs: success ? [{ namespace, name: relation(node, id) }] : [],
      }),
    );
  }
  return events;
}
