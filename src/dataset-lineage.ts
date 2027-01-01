import { withStandardFacetMetadata } from "./builders.js";
import type {
  ColumnLineageDatasetFacetSchema,
  DatasetFacets,
  DataQualityAssertionsDatasetFacet,
  DataQualityMetricsInputDatasetFacet,
  SchemaDatasetFacetSchema,
} from "./generated/facets.js";
import type { InputDataset, OutputDataset } from "./types.js";

export interface LineageField {
  readonly name: string;
  readonly type?: string;
  readonly description?: string;
}

export interface LineageInputField<Alias extends string = string> {
  /** Local key in inputs. The emitted field contains the physical namespace and name. */
  readonly input: Alias;
  readonly field: string;
  readonly transformations?: readonly {
    readonly type: "DIRECT" | "INDIRECT";
    readonly subtype?: string;
    readonly description?: string;
    readonly masking?: boolean;
  }[];
}

export interface LineageDataset<Field = LineageField> {
  readonly namespace: string;
  readonly name: string;
  readonly fields: readonly Field[];
  /** External dataset version, preserved as text even for large numeric identifiers. */
  readonly version?: string;
  readonly rowCount?: number;
}

/** Per-run observations about the exact input version that was checked. */
export interface LineageInputQuality {
  readonly assertions?: readonly DataQualityAssertionsDatasetFacet["assertions"][number][];
  readonly columnMetrics?: DataQualityMetricsInputDatasetFacet["columnMetrics"];
}

export interface LineageInput extends LineageDataset<LineageField> {
  readonly quality?: LineageInputQuality;
}

export interface DatasetLineageOptions<Alias extends string = string> {
  readonly producer: string;
  readonly inputs: Readonly<Record<Alias, LineageInput>>;
  readonly outputs: readonly LineageDataset<LineageField & {
    readonly inputFields?: readonly LineageInputField<NoInfer<Alias>>[];
  }>[];
}

function requireText(value: string, label: string): void {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(`Expected a nonempty ${label}.`);
}

function describe(dataset: LineageDataset<LineageField>, seen: Set<string>, producer: string) {
  const { namespace, name, fields, version, rowCount } = dataset;
  requireText(namespace, "dataset namespace");
  requireText(name, "dataset name");
  // An OpenLineage column reference identifies a dataset by namespace and name alone.
  const key = JSON.stringify([namespace, name]);
  if (seen.has(key)) throw new RangeError(`Duplicate dataset ${key}.`);
  seen.add(key);
  if (rowCount !== undefined && (!Number.isSafeInteger(rowCount) || rowCount < 0)) {
    throw new RangeError(`Expected a nonnegative safe row count for ${key}.`);
  }
  const names = new Set<string>();
  const schema = fields.map(({ name, type, description }) => {
    requireText(name, "field name");
    if (names.has(name)) throw new RangeError(`Duplicate field ${name} in ${key}.`);
    names.add(name);
    const field: SchemaDatasetFacetSchema.SchemaDatasetFacetFields = { name };
    if (type !== undefined) field.type = type;
    if (description !== undefined) field.description = description;
    return field;
  });
  const facets: DatasetFacets = {
    schema: withStandardFacetMetadata("dataset", "schema", { fields: schema }, producer),
  };
  if (version !== undefined) {
    requireText(version, "dataset version");
    facets.version = withStandardFacetMetadata("dataset", "version", { datasetVersion: version }, producer);
  }
  return { names, facets };
}

function addQuality(
  input: InputDataset,
  quality: LineageInputQuality,
  fields: Set<string>,
  rowCount: number | undefined,
  producer: string,
): void {
  const checkField = (field: string) => {
    if (!fields.has(field)) throw new RangeError(`Unknown quality field ${field} in ${input.name}.`);
  };
  const { assertions, columnMetrics } = quality;
  if (assertions !== undefined) {
    for (const { assertion, success, column, status, severity } of assertions) {
      requireText(assertion, "quality assertion");
      if (column !== undefined) checkField(column);
      if (typeof success !== "boolean") throw new TypeError("Expected a boolean quality assertion result.");
      if (status !== undefined && (!["pass", "fail", "error", "skip"].includes(status) || success !== (status === "pass"))) {
        throw new RangeError(`Invalid quality assertion status ${status} for success=${success}.`);
      }
      if (severity !== undefined && severity !== "error" && severity !== "warn") {
        throw new RangeError(`Invalid quality assertion severity ${severity}.`);
      }
    }
    (input.inputFacets ??= {}).dataQualityAssertions = withStandardFacetMetadata(
      "input", "dataQualityAssertions", { assertions: structuredClone([...assertions]) }, producer,
    );
  }
  if (columnMetrics !== undefined) {
    for (const [field, metrics] of Object.entries(columnMetrics)) {
      checkField(field);
      for (const key of ["count", "nullCount", "distinctCount"] as const) {
        const value = metrics[key];
        if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) {
          throw new RangeError(`Expected a nonnegative safe ${key} for ${field}.`);
        }
      }
      for (const value of [metrics.min, metrics.max, metrics.sum, ...Object.values(metrics.quantiles ?? {})]) {
        if (value !== undefined && !Number.isFinite(value)) {
          throw new RangeError(`Expected finite quality metrics for ${field}.`);
        }
      }
    }
    (input.inputFacets ??= {}).dataQualityMetrics = withStandardFacetMetadata(
      "input", "dataQualityMetrics", {
        ...(rowCount !== undefined && { rowCount }),
        columnMetrics: structuredClone(columnMetrics),
      }, producer,
    );
  }
}

/** Build the inputs and outputs of a run or job, resolving field references once per schema. */
export function createDatasetLineage<Alias extends string>(
  options: DatasetLineageOptions<Alias>,
): { inputs: InputDataset[]; outputs: OutputDataset[] } {
  const { producer } = options;
  requireText(producer, "producer");
  const sources = new Map<string, { namespace: string; name: string; names: Set<string> }>();
  const seen = new Set<string>();
  const inputs: InputDataset[] = [];
  for (const alias of Object.keys(options.inputs) as Alias[]) {
    requireText(alias, "input alias");
    const dataset = options.inputs[alias];
    const { namespace, name, rowCount } = dataset;
    const { names, facets } = describe(dataset, seen, producer);
    sources.set(alias, { namespace, name, names });
    const input: InputDataset = { namespace, name, facets };
    if (rowCount !== undefined) {
      input.inputFacets = {
        inputStatistics: withStandardFacetMetadata("input", "inputStatistics", { rowCount }, producer),
      };
    }
    if (dataset.quality !== undefined) addQuality(input, dataset.quality, names, rowCount, producer);
    inputs.push(input);
  }

  function resolve(ref: LineageInputField): ColumnLineageDatasetFacetSchema.InputField {
    const source = sources.get(ref.input);
    if (!source) throw new RangeError(`Unknown input ${ref.input}.`);
    if (!source.names.has(ref.field)) throw new RangeError(`Unknown field ${ref.field} in input ${ref.input}.`);
    const { namespace, name } = source;
    const result: ColumnLineageDatasetFacetSchema.InputField = { namespace, name, field: ref.field };
    if (ref.transformations !== undefined) {
      result.transformations = ref.transformations.map((item) => {
        if (item.type !== "DIRECT" && item.type !== "INDIRECT") {
          throw new RangeError(`Unknown transformation type ${item.type}.`);
        }
        return { ...item };
      });
    }
    return result;
  }

  // An in-place update can legitimately read and write the same dataset.
  seen.clear();
  const outputs = options.outputs.map((dataset): OutputDataset => {
    const { namespace, name, rowCount } = dataset;
    const { facets } = describe(dataset, seen, producer);
    const entries: [string, { inputFields: ColumnLineageDatasetFacetSchema.InputField[] }][] = [];
    for (const field of dataset.fields) {
      if (field.inputFields !== undefined) {
        entries.push([field.name, { inputFields: field.inputFields.map(resolve) }]);
      }
    }
    if (entries.length) {
      facets.columnLineage = withStandardFacetMetadata("dataset", "columnLineage",
        { fields: Object.fromEntries(entries) }, producer);
    }
    const output: OutputDataset = { namespace, name, facets };
    if (rowCount !== undefined) {
      output.outputFacets = {
        outputStatistics: withStandardFacetMetadata("output", "outputStatistics", { rowCount }, producer),
      };
    }
    return output;
  });
  return { inputs, outputs };
}
