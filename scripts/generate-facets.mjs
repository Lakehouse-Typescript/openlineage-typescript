import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const facetDirectory = path.join(projectRoot, "spec", "facets");
const outputPath = path.join(projectRoot, "src", "generated", "facets.ts");
const versionOutputPath = path.join(projectRoot, "src", "generated", "spec-version.ts");
const coreSchemaPath = path.join(projectRoot, "spec", "OpenLineage.json");
const coreSchema = JSON.parse(await readFile(coreSchemaPath, "utf8"));
const versionMatch = coreSchema.$id?.match(/\/spec\/(\d+-\d+-\d+)\/OpenLineage\.json$/);
if (!versionMatch) throw new Error(`OpenLineage spec ID must contain a version: ${coreSchema.$id}`);
const specVersionId = versionMatch[1];
const specVersion = specVersionId.replaceAll("-", ".");

const coreTypes = {
  BaseFacet: "CoreBaseFacet",
  RunFacet: "CoreRunFacet",
  JobFacet: "CoreJobFacet",
  DatasetFacet: "CoreDatasetFacet",
  InputDatasetFacet: "CoreInputDatasetFacet",
  OutputDatasetFacet: "CoreOutputDatasetFacet",
};

const supportedSchemaTypes = new Set(["object", "array", "string", "integer", "number", "boolean", "null"]);
const unsupportedStructuralKeywords = new Set([
  "not",
  "if",
  "then",
  "else",
  "prefixItems",
  "contains",
  "patternProperties",
  "propertyNames",
  "unevaluatedProperties",
  "unevaluatedItems",
  "dependentSchemas",
  "dependencies",
  "$dynamicRef",
  "$recursiveRef",
  "contentSchema",
]);
const referenceAnnotations = new Set([
  "$ref",
  "$comment",
  "description",
  "title",
  "examples",
  "example",
  "default",
  "deprecated",
]);
function assertSupportedSchema(schemaPart, fileName, schemaPath = "$") {
  if (schemaPart === true || schemaPart === false) return;
  if (typeof schemaPart !== "object" || schemaPart === null) return;

  for (const keyword of unsupportedStructuralKeywords) {
    if (Object.hasOwn(schemaPart, keyword)) {
      throw new Error(
        `Unsupported structural JSON Schema keyword ${keyword} in ${fileName} at ${schemaPath}.`,
      );
    }
  }

  if (Object.hasOwn(schemaPart, "type")) {
    const schemaTypes = Array.isArray(schemaPart.type) ? schemaPart.type : [schemaPart.type];
    if (schemaTypes.some((type) => !supportedSchemaTypes.has(type))) {
      throw new Error(`Unsupported JSON Schema type in ${fileName} at ${schemaPath}.`);
    }
  }

  if (typeof schemaPart.$ref === "string") {
    const siblings = Object.keys(schemaPart).filter((keyword) => !referenceAnnotations.has(keyword));
    if (siblings.length > 0) {
      throw new Error(
        `Unsupported validation keywords next to $ref in ${fileName} at ${schemaPath}: ${siblings.join(", ")}.`,
      );
    }
  }

  for (const keyword of ["$defs", "definitions", "properties"]) {
    if (!Object.hasOwn(schemaPart, keyword)) continue;
    const schemas = schemaPart[keyword];
    if (typeof schemas !== "object" || schemas === null || Array.isArray(schemas)) {
      throw new Error(`Expected a schema map for ${keyword} in ${fileName} at ${schemaPath}.`);
    }
    for (const [name, nestedSchema] of Object.entries(schemas)) {
      assertSupportedSchema(nestedSchema, fileName, `${schemaPath}.${keyword}.${name}`);
    }
  }

  for (const keyword of ["allOf", "anyOf", "oneOf"]) {
    if (!Object.hasOwn(schemaPart, keyword)) continue;
    const schemas = schemaPart[keyword];
    if (!Array.isArray(schemas)) {
      throw new Error(`Expected a schema array for ${keyword} in ${fileName} at ${schemaPath}.`);
    }
    schemas.forEach((nestedSchema, index) =>
      assertSupportedSchema(nestedSchema, fileName, `${schemaPath}.${keyword}[${index}]`),
    );
  }

  if (Object.hasOwn(schemaPart, "dependentRequired")) {
    const dependencies = schemaPart.dependentRequired;
    if (typeof dependencies !== "object" || dependencies === null || Array.isArray(dependencies)) {
      throw new Error(`Expected a dependency map for dependentRequired in ${fileName} at ${schemaPath}.`);
    }
    for (const [trigger, requiredNames] of Object.entries(dependencies)) {
      if (!Array.isArray(requiredNames) || requiredNames.some((name) => typeof name !== "string")) {
        throw new Error(
          `Expected dependentRequired.${trigger} to be an array of property names in ${fileName} at ${schemaPath}.`,
        );
      }
    }
  }

  for (const keyword of ["items", "additionalProperties"]) {
    if (!Object.hasOwn(schemaPart, keyword)) continue;
    const nestedSchema = schemaPart[keyword];
    if (Array.isArray(nestedSchema)) {
      throw new Error(`Tuple-style ${keyword} is unsupported in ${fileName} at ${schemaPath}.`);
    }
    assertSupportedSchema(nestedSchema, fileName, `${schemaPath}.${keyword}`);
  }
}

const registry = {
  run: {
    environmentVariables: "EnvironmentVariablesRunFacet",
    errorMessage: "ErrorMessageRunFacet",
    executionParameters: "ExecutionParametersRunFacet",
    externalQuery: "ExternalQueryRunFacet",
    extractionError: "ExtractionErrorRunFacet",
    jobDependencies: "JobDependenciesRunFacet",
    nominalTime: "NominalTimeRunFacet",
    parent: "ParentRunFacet",
    processing_engine: "ProcessingEngineRunFacet",
    tags: "TagsRunFacet",
    test: "TestRunFacet",
  },
  job: {
    documentation: "DocumentationJobFacet",
    jobType: "JobTypeJobFacet",
    lineage: "LineageJobFacet",
    ownership: "OwnershipJobFacet",
    parent: "ParentJobFacet",
    sql: "SQLJobFacet",
    sourceCode: "SourceCodeJobFacet",
    sourceCodeLocation: "SourceCodeLocationJobFacet",
    tags: "TagsJobFacet",
  },
  dataset: {
    catalog: "CatalogDatasetFacet",
    columnLineage: "ColumnLineageDatasetFacet",
    dataQualityMetrics: "DataQualityMetricsDatasetFacet",
    datasetType: "DatasetTypeDatasetFacet",
    version: "DatasetVersionDatasetFacet",
    dataSource: "DatasourceDatasetFacet",
    documentation: "DocumentationDatasetFacet",
    hierarchy: "HierarchyDatasetFacet",
    lifecycleStateChange: "LifecycleStateChangeDatasetFacet",
    lineage: "LineageDatasetFacet",
    ownership: "OwnershipDatasetFacet",
    schema: "SchemaDatasetFacet",
    storage: "StorageDatasetFacet",
    symlinks: "SymlinksDatasetFacet",
    tags: "TagsDatasetFacet",
  },
  input: {
    dataQualityAssertions: "DataQualityAssertionsDatasetFacet",
    dataQualityMetrics: "DataQualityMetricsInputDatasetFacet",
    inputStatistics: "InputStatisticsInputDatasetFacet",
    subset: "InputSubsetInputDatasetFacet",
  },
  output: {
    outputStatistics: "OutputStatisticsOutputDatasetFacet",
    subset: "OutputSubsetOutputDatasetFacet",
  },
};

function quotedProperty(name) {
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);
}

function indentContinuation(value, spaces) {
  return value.replaceAll("\n", `\n${" ".repeat(spaces)}`);
}

function isObjectSchema(schema) {
  return (
    schema.type === "object" ||
    schema.properties !== undefined ||
    Object.hasOwn(schema, "additionalProperties")
  );
}

function objectTypeFromSchema(schema) {
  const properties = Object.entries(schema.properties ?? {});
  const required = new Set(schema.required ?? []);
  const additionalProperties = Object.hasOwn(schema, "additionalProperties")
    ? schema.additionalProperties
    : true;
  const lines = properties.map(([name, property]) => {
    const optional = required.has(name) ? "" : "?";
    return `  ${quotedProperty(name)}${optional}: ${indentContinuation(typeFromSchema(property), 2)};`;
  });

  if (additionalProperties === true) {
    lines.push("  [property: string]: JsonValue | undefined;");
  } else if (additionalProperties && typeof additionalProperties === "object") {
    lines.push(`  [property: string]: ${indentContinuation(typeFromSchema(additionalProperties), 2)};`);
  }

  if (lines.length === 0 && additionalProperties !== false) {
    if (additionalProperties === true) return "Record<string, JsonValue>";
    return `Record<string, ${typeFromSchema(additionalProperties)}>`;
  }
  let objectType = lines.length === 0 ? "Record<string, never>" : `{\n${lines.join("\n")}\n}`;

  for (const [trigger, dependencies] of Object.entries(schema.dependentRequired ?? {})) {
    const presentFields = [...new Set([trigger, ...dependencies])]
      .map((name) => {
        const propertyType = typeFromSchema(schema.properties?.[name] ?? true);
        return `    ${quotedProperty(name)}: ${indentContinuation(propertyType, 4)};`;
      })
      .join("\n");
    const triggerAbsent = `{ ${quotedProperty(trigger)}?: never }`;
    objectType = `(${objectType}) & (\n  ${triggerAbsent} | {\n${presentFields}\n  }\n)`;
  }

  return objectType;
}

function composeType(schema, keyword, separator) {
  const composed = schema[keyword].map(typeFromSchema).join(separator);
  if (!isObjectSchema(schema)) return composed;
  return `(${composed}) & (${objectTypeFromSchema(schema)})`;
}

function typeFromSchema(schema) {
  if (schema === true || schema === undefined) return "JsonValue";
  if (schema === false) return "never";
  if (schema.$ref) {
    if (schema.$ref.startsWith("#/$defs/")) return schema.$ref.slice("#/$defs/".length);
    const referenceDocument = schema.$ref.split("#", 1)[0];
    if (referenceDocument !== coreSchema.$id) {
      throw new Error(`Facet schema references a different OpenLineage version: ${schema.$ref}`);
    }
    const definition = schema.$ref.split("#/$defs/").at(-1);
    const resolved = coreTypes[definition];
    if (!resolved) throw new Error(`Unsupported OpenLineage schema reference: ${schema.$ref}`);
    return resolved;
  }
  if (Object.hasOwn(schema, "const")) return JSON.stringify(schema.const);
  if (Array.isArray(schema.enum)) return schema.enum.map((value) => JSON.stringify(value)).join(" | ");
  if (Array.isArray(schema.oneOf)) return composeType(schema, "oneOf", " | ");
  if (Array.isArray(schema.anyOf)) return composeType(schema, "anyOf", " | ");
  if (Array.isArray(schema.allOf)) return composeType(schema, "allOf", " & ");
  if (Array.isArray(schema.type)) return schema.type.map((type) => typeFromSchema({ ...schema, type })).join(" | ");

  if (schema.type === "array") {
    return `Array<${typeFromSchema(schema.items ?? true)}>`;
  }

  if (isObjectSchema(schema)) return objectTypeFromSchema(schema);

  if (schema.type === "string") return "string";
  if (schema.type === "integer" || schema.type === "number") return "number";
  if (schema.type === "boolean") return "boolean";
  if (schema.type === "null") return "null";
  return "JsonValue";
}

function namespaceName(fileName) {
  return `${path.basename(fileName, ".json")}Schema`;
}

const files = (await readdir(facetDirectory)).filter((name) => name.endsWith(".json")).sort();
const schemas = new Map();
const availableTypes = new Map();
const facetDefinitions = new Map();

for (const fileName of files) {
  const schema = JSON.parse(await readFile(path.join(facetDirectory, fileName), "utf8"));
  assertSupportedSchema(schema, fileName);
  if (typeof schema.$id !== "string" || !schema.$id.startsWith("https://openlineage.io/spec/facets/")) {
    throw new Error(`${fileName} must define a versioned OpenLineage facet schema ID.`);
  }
  const namespace = namespaceName(fileName);
  schemas.set(fileName, { schema, namespace });

  for (const typeName of Object.keys(schema.$defs ?? {})) {
    if (typeName.endsWith("Facet")) {
      if (availableTypes.has(typeName)) {
        throw new Error(`Facet type ${typeName} is defined in more than one schema.`);
      }
      availableTypes.set(typeName, `${namespace}.${typeName}`);
      facetDefinitions.set(typeName, { fileName, namespace, schema });
    }
  }
}

function references(schemaPart, definitions, found = new Set(), seen = new Set()) {
  if (Array.isArray(schemaPart)) {
    for (const item of schemaPart) references(item, definitions, found, seen);
    return found;
  }
  if (typeof schemaPart !== "object" || schemaPart === null) return found;

  if (typeof schemaPart.$ref === "string") {
    found.add(schemaPart.$ref);
    if (schemaPart.$ref.startsWith("#/$defs/")) {
      const name = schemaPart.$ref.slice("#/$defs/".length);
      if (!seen.has(name)) {
        seen.add(name);
        references(definitions[name], definitions, found, seen);
      }
    }
  }

  for (const value of Object.values(schemaPart)) references(value, definitions, found, seen);
  return found;
}

const entityBase = {
  run: "RunFacet",
  job: "JobFacet",
  dataset: "DatasetFacet",
  input: "InputDatasetFacet",
  output: "OutputDatasetFacet",
};

for (const [entity, entries] of Object.entries(registry)) {
  for (const [key, typeName] of Object.entries(entries)) {
    const definition = facetDefinitions.get(typeName);
    if (!definition) {
      throw new Error(`Missing ${entity} facet type ${typeName} for key ${key}.`);
    }
    const rootProperty = definition.schema.properties?.[key];
    if (!rootProperty) throw new Error(`Missing ${key} property in ${definition.fileName}.`);

    const rootRefs = references(rootProperty, definition.schema.$defs ?? {});
    if (![...rootRefs].some((ref) => ref.endsWith(`#/$defs/${typeName}`))) {
      throw new Error(`${key} in ${definition.fileName} does not reference ${typeName}.`);
    }

    const typeRefs = references(definition.schema.$defs[typeName], definition.schema.$defs ?? {});
    const expectedBaseRef = `#/$defs/${entityBase[entity]}`;
    if (![...typeRefs].some((ref) => ref.endsWith(expectedBaseRef))) {
      throw new Error(`${typeName} does not extend the ${entity} facet base.`);
    }
  }
}

for (const [fileName, { schema }] of schemas) {
  for (const key of Object.keys(schema.properties ?? {})) {
    const mapped = Object.values(registry).some((entries) =>
      Object.entries(entries).some(
        ([registeredKey, typeName]) =>
          registeredKey === key && facetDefinitions.get(typeName)?.fileName === fileName,
      ),
    );
    if (!mapped) throw new Error(`Facet key ${key} in ${fileName} is missing from the registry.`);
  }
}

const lines = [
  `// Generated from OpenLineage ${specVersion} facet schemas by scripts/generate-facets.mjs.`,
  'import type { CoreDatasetFacet, CoreInputDatasetFacet, CoreJobFacet, CoreOutputDatasetFacet, CoreRunFacet, JsonValue } from "../base.js";',
  "",
];

for (const [fileName, { schema, namespace }] of schemas) {
  lines.push(`export namespace ${namespace} {`);
  for (const [typeName, definition] of Object.entries(schema.$defs ?? {})) {
    const type = indentContinuation(typeFromSchema(definition), 2);
    lines.push(`  export type ${typeName} = ${type};`);
  }
  lines.push("}", "");

  for (const typeName of Object.keys(schema.$defs ?? {})) {
    if (availableTypes.get(typeName) === `${namespace}.${typeName}`) {
      lines.push(`export type ${typeName} = ${namespace}.${typeName};`);
    }
  }
  lines.push("");
}

const entityType = {
  run: "CoreRunFacet",
  job: "CoreJobFacet",
  dataset: "CoreDatasetFacet",
  input: "CoreInputDatasetFacet",
  output: "CoreOutputDatasetFacet",
};
const entityInputBaseType = {
  run: "object",
  job: 'Pick<CoreJobFacet, "_deleted">',
  dataset: 'Pick<CoreDatasetFacet, "_deleted">',
  input: "object",
  output: "object",
};
const coreFacetDefinition = {
  run: "RunFacet",
  job: "JobFacet",
  dataset: "DatasetFacet",
  input: "InputDatasetFacet",
  output: "OutputDatasetFacet",
};
const standardTypeName = {
  run: "StandardRunFacetTypes",
  job: "StandardJobFacetTypes",
  dataset: "StandardDatasetFacetTypes",
  input: "StandardInputDatasetFacetTypes",
  output: "StandardOutputDatasetFacetTypes",
};
const entityName = {
  run: "RunFacets",
  job: "JobFacets",
  dataset: "DatasetFacets",
  input: "InputDatasetFacets",
  output: "OutputDatasetFacets",
};

function standardFacetInputType(typeName, entity) {
  const definition = facetDefinitions.get(typeName);
  const facetSchema = definition.schema.$defs[typeName];
  const baseReference = `${coreSchema.$id}#/$defs/${coreFacetDefinition[entity]}`;
  const parts = [];
  let foundBase = false;

  if (Array.isArray(facetSchema.allOf)) {
    for (const part of facetSchema.allOf) {
      if (part.$ref === baseReference) {
        foundBase = true;
      } else {
        parts.push(typeFromSchema(part));
      }
    }
  } else {
    parts.push(typeFromSchema(facetSchema));
  }

  if (!foundBase) {
    throw new Error(`${typeName} does not directly reference ${coreFacetDefinition[entity]}.`);
  }
  if (isObjectSchema(facetSchema)) parts.push(objectTypeFromSchema(facetSchema));

  return `${entityInputBaseType[entity]} & (${parts.join(" & ") || "object"}) & { _producer?: never; _schemaURL?: never }`;
}

const inputTypeNames = new Set();
for (const [entity, entries] of Object.entries(registry)) {
  for (const typeName of Object.values(entries)) {
    const definition = facetDefinitions.get(typeName);
    const inputTypeName = `${typeName}Input`;
    if (inputTypeNames.has(inputTypeName) || Object.hasOwn(definition.schema.$defs, inputTypeName)) {
      throw new Error(`Generated standard facet input type ${inputTypeName} conflicts with another type.`);
    }
    inputTypeNames.add(inputTypeName);
    lines.push(`export namespace ${definition.namespace} {`);
    const inputType = indentContinuation(standardFacetInputType(typeName, entity), 2);
    lines.push(`  export type ${inputTypeName} = ${inputType};`);
    lines.push("}", "");
  }
}

for (const [entity, entries] of Object.entries(registry)) {
  lines.push(`export interface ${standardTypeName[entity]} {`);
  for (const [key, typeName] of Object.entries(entries)) {
    lines.push(`  ${quotedProperty(key)}: ${typeName};`);
  }
  lines.push("}", "");
  lines.push(`export interface ${standardTypeName[entity]}Input {`);
  for (const [key, typeName] of Object.entries(entries)) {
    const namespace = facetDefinitions.get(typeName).namespace;
    lines.push(`  ${quotedProperty(key)}: ${namespace}.${typeName}Input;`);
  }
  lines.push("}", "");
  lines.push(
    `export type ${entityName[entity]} = Partial<${standardTypeName[entity]}> & Record<string, ${entityType[entity]} | undefined>;`,
    "",
  );
}

lines.push("export interface StandardFacetTypes {");
for (const entity of Object.keys(registry)) {
  lines.push(`  ${entity}: ${standardTypeName[entity]};`);
}
lines.push("}", "");

lines.push("export interface StandardFacetInputTypes {");
for (const entity of Object.keys(registry)) {
  lines.push(`  ${entity}: ${standardTypeName[entity]}Input;`);
}
lines.push("}", "");

lines.push("export const STANDARD_FACET_SCHEMA_URLS = Object.freeze({");
for (const [entity, entries] of Object.entries(registry)) {
  lines.push(`  ${entity}: Object.freeze({`);
  for (const [key, typeName] of Object.entries(entries)) {
    const definition = facetDefinitions.get(typeName);
    const schemaURL = `${definition.schema.$id}#/$defs/${typeName}`;
    lines.push(`    ${quotedProperty(key)}: ${JSON.stringify(schemaURL)},`);
  }
  lines.push("  }),");
}
lines.push("} as const);", "");

lines.push("export type AnyStandardFacet =");
const registeredFacetTypes = [
  ...new Set(Object.values(registry).flatMap((entries) => Object.values(entries))),
].sort();
lines.push(registeredFacetTypes.map((name) => `  | ${name}`).join("\n") + ";");
lines.push("");

await writeFile(outputPath, `${lines.join("\n").trimEnd()}\n`);
await writeFile(
  versionOutputPath,
  `// Generated from spec/OpenLineage.json.\nexport const OPENLINEAGE_SPEC_VERSION = "${specVersion}" as const;\n`,
);
console.log(`Generated standard facet types from ${files.length} OpenLineage schemas.`);
