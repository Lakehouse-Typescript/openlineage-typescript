// Generated from OpenLineage 2.0.2 facet schemas by scripts/generate-facets.mjs.
import type { CoreDatasetFacet, CoreInputDatasetFacet, CoreJobFacet, CoreOutputDatasetFacet, CoreRunFacet, JsonValue } from "../base.js";

export namespace BaseSubsetDatasetFacetSchema {
  export type BaseSubsetDatasetFacet = InputSubsetInputDatasetFacet | OutputSubsetOutputDatasetFacet;
  export type OutputSubsetOutputDatasetFacet = CoreOutputDatasetFacet & {
    outputCondition: BaseSubsetCondition;
    [property: string]: JsonValue | undefined;
  };
  export type InputSubsetInputDatasetFacet = CoreInputDatasetFacet & {
    inputCondition: BaseSubsetCondition;
    [property: string]: JsonValue | undefined;
  };
  export type BaseSubsetCondition = (LocationSubsetCondition | PartitionSubsetCondition | BinarySubsetCondition | CompareSubsetCondition) & ({
    [property: string]: JsonValue | undefined;
  });
  export type BinarySubsetCondition = {
    left: BaseSubsetCondition;
    right: BaseSubsetCondition;
    type: "binary";
    operator: string;
    [property: string]: JsonValue | undefined;
  };
  export type CompareSubsetCondition = {
    type: "compare";
    left: FieldBaseCompareExpression | LiteralCompareExpression;
    right: FieldBaseCompareExpression | LiteralCompareExpression;
    comparison: string;
    [property: string]: JsonValue | undefined;
  };
  export type FieldBaseCompareExpression = {
    type: "field";
    field: string;
    [property: string]: JsonValue | undefined;
  };
  export type LiteralCompareExpression = {
    type: "literal";
    value: string;
    [property: string]: JsonValue | undefined;
  };
  export type PartitionSubsetCondition = {
    type: "partition";
    partitions: Array<{
      identifier?: string;
      dimensions: {
        [property: string]: JsonValue | undefined;
      };
      [property: string]: JsonValue | undefined;
    }>;
    [property: string]: JsonValue | undefined;
  };
  export type LocationSubsetCondition = {
    type: "location";
    locations: Array<string>;
    [property: string]: JsonValue | undefined;
  };
}

export type BaseSubsetDatasetFacet = BaseSubsetDatasetFacetSchema.BaseSubsetDatasetFacet;
export type OutputSubsetOutputDatasetFacet = BaseSubsetDatasetFacetSchema.OutputSubsetOutputDatasetFacet;
export type InputSubsetInputDatasetFacet = BaseSubsetDatasetFacetSchema.InputSubsetInputDatasetFacet;

export namespace CatalogDatasetFacetSchema {
  export type CatalogDatasetFacet = (CoreDatasetFacet & {
    framework: string;
    type: string;
    name: string;
    metadataUri?: string;
    warehouseUri?: string;
    source?: string;
    catalogProperties?: {
      [property: string]: string;
    };
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type CatalogDatasetFacet = CatalogDatasetFacetSchema.CatalogDatasetFacet;

export namespace ColumnLineageDatasetFacetSchema {
  export type ColumnLineageDatasetFacet = (CoreDatasetFacet & {
    fields: {
      [property: string]: {
        inputFields: Array<InputField>;
        transformationDescription?: string;
        transformationType?: string;
        [property: string]: JsonValue | undefined;
      };
    };
    dataset?: Array<InputField>;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
  export type InputField = {
    namespace: string;
    name: string;
    field: string;
    transformations?: Array<{
      type: string;
      subtype?: string;
      description?: string;
      masking?: boolean;
      [property: string]: JsonValue | undefined;
    }>;
    [property: string]: JsonValue | undefined;
  };
}

export type ColumnLineageDatasetFacet = ColumnLineageDatasetFacetSchema.ColumnLineageDatasetFacet;

export namespace DataQualityAssertionsDatasetFacetSchema {
  export type DataQualityAssertionsDatasetFacet = (CoreInputDatasetFacet & {
    assertions: Array<{
      assertion: string;
      success: boolean;
      column?: string;
      severity?: string;
      name?: string;
      description?: string;
      expected?: string;
      actual?: string;
      content?: string;
      contentType?: string;
      params?: {
        [property: string]: JsonValue | undefined;
      };
      status?: string;
      [property: string]: JsonValue | undefined;
    }>;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type DataQualityAssertionsDatasetFacet = DataQualityAssertionsDatasetFacetSchema.DataQualityAssertionsDatasetFacet;

export namespace DataQualityMetricsDatasetFacetSchema {
  export type DataQualityMetricsDatasetFacet = (CoreDatasetFacet & {
    rowCount?: number;
    bytes?: number;
    fileCount?: number;
    lastUpdated?: string;
    captureDate?: string;
    columnMetrics: {
      [property: string]: {
        nullCount?: number;
        distinctCount?: number;
        sum?: number;
        count?: number;
        min?: number;
        max?: number;
        quantiles?: {
          [property: string]: number;
        };
        [property: string]: JsonValue | undefined;
      };
    };
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type DataQualityMetricsDatasetFacet = DataQualityMetricsDatasetFacetSchema.DataQualityMetricsDatasetFacet;

export namespace DataQualityMetricsInputDatasetFacetSchema {
  export type DataQualityMetricsInputDatasetFacet = (CoreInputDatasetFacet & {
    rowCount?: number;
    bytes?: number;
    fileCount?: number;
    lastUpdated?: string;
    columnMetrics: {
      [property: string]: {
        nullCount?: number;
        distinctCount?: number;
        sum?: number;
        count?: number;
        min?: number;
        max?: number;
        quantiles?: {
          [property: string]: number;
        };
        [property: string]: JsonValue | undefined;
      };
    };
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type DataQualityMetricsInputDatasetFacet = DataQualityMetricsInputDatasetFacetSchema.DataQualityMetricsInputDatasetFacet;

export namespace DatasetTypeDatasetFacetSchema {
  export type DatasetTypeDatasetFacet = (CoreDatasetFacet & {
    datasetType: string;
    subType?: string;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type DatasetTypeDatasetFacet = DatasetTypeDatasetFacetSchema.DatasetTypeDatasetFacet;

export namespace DatasetVersionDatasetFacetSchema {
  export type DatasetVersionDatasetFacet = (CoreDatasetFacet & {
    datasetVersion: string;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type DatasetVersionDatasetFacet = DatasetVersionDatasetFacetSchema.DatasetVersionDatasetFacet;

export namespace DatasourceDatasetFacetSchema {
  export type DatasourceDatasetFacet = (CoreDatasetFacet & {
    name?: string;
    uri?: string;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type DatasourceDatasetFacet = DatasourceDatasetFacetSchema.DatasourceDatasetFacet;

export namespace DocumentationDatasetFacetSchema {
  export type DocumentationDatasetFacet = (CoreDatasetFacet & {
    description: string;
    contentType?: string;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type DocumentationDatasetFacet = DocumentationDatasetFacetSchema.DocumentationDatasetFacet;

export namespace DocumentationJobFacetSchema {
  export type DocumentationJobFacet = (CoreJobFacet & {
    description: string;
    contentType?: string;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type DocumentationJobFacet = DocumentationJobFacetSchema.DocumentationJobFacet;

export namespace EnvironmentVariablesRunFacetSchema {
  export type EnvironmentVariable = {
    name: string;
    value: string;
    [property: string]: JsonValue | undefined;
  };
  export type EnvironmentVariablesRunFacet = (CoreRunFacet & {
    environmentVariables: Array<EnvironmentVariable>;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type EnvironmentVariablesRunFacet = EnvironmentVariablesRunFacetSchema.EnvironmentVariablesRunFacet;

export namespace ErrorMessageRunFacetSchema {
  export type ErrorMessageRunFacet = (CoreRunFacet & {
    message: string;
    programmingLanguage: string;
    stackTrace?: string;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type ErrorMessageRunFacet = ErrorMessageRunFacetSchema.ErrorMessageRunFacet;

export namespace ExecutionParametersRunFacetSchema {
  export type ExecutionParameter = {
    key: string;
    name?: string;
    description?: string;
    value?: string;
  };
  export type ExecutionParametersRunFacet = (CoreRunFacet & {
    parameters?: Array<ExecutionParameter>;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type ExecutionParametersRunFacet = ExecutionParametersRunFacetSchema.ExecutionParametersRunFacet;

export namespace ExternalQueryRunFacetSchema {
  export type ExternalQueryRunFacet = (CoreRunFacet & {
    externalQueryId: string;
    source: string;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type ExternalQueryRunFacet = ExternalQueryRunFacetSchema.ExternalQueryRunFacet;

export namespace ExtractionErrorRunFacetSchema {
  export type ExtractionErrorRunFacet = CoreRunFacet & {
    totalTasks: number;
    failedTasks: number;
    errors: Array<{
      errorMessage: string;
      stackTrace?: string;
      task?: string;
      taskNumber?: number;
      [property: string]: JsonValue | undefined;
    }>;
    [property: string]: JsonValue | undefined;
  };
}

export type ExtractionErrorRunFacet = ExtractionErrorRunFacetSchema.ExtractionErrorRunFacet;

export namespace HierarchyDatasetFacetSchema {
  export type HierarchyDatasetFacetLevel = {
    type: string;
    name: string;
    [property: string]: JsonValue | undefined;
  };
  export type HierarchyDatasetFacet = (CoreDatasetFacet & {
    hierarchy: Array<HierarchyDatasetFacetLevel>;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type HierarchyDatasetFacet = HierarchyDatasetFacetSchema.HierarchyDatasetFacet;

export namespace InputStatisticsInputDatasetFacetSchema {
  export type InputStatisticsInputDatasetFacet = CoreInputDatasetFacet & {
    rowCount?: number;
    size?: number;
    fileCount?: number;
    [property: string]: JsonValue | undefined;
  };
}

export type InputStatisticsInputDatasetFacet = InputStatisticsInputDatasetFacetSchema.InputStatisticsInputDatasetFacet;

export namespace JobDependenciesRunFacetSchema {
  export type RunIdentifier = {
    runId: string;
    [property: string]: JsonValue | undefined;
  };
  export type JobIdentifier = {
    namespace: string;
    name: string;
    [property: string]: JsonValue | undefined;
  };
  export type JobDependency = {
    job: JobIdentifier;
    run?: RunIdentifier;
    dependency_type?: string;
    sequence_trigger_rule?: string;
    status_trigger_rule?: string;
    [property: string]: JsonValue | undefined;
  };
  export type JobDependenciesRunFacet = (CoreRunFacet & {
    upstream?: Array<JobDependency>;
    downstream?: Array<JobDependency>;
    trigger_rule?: string;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type JobDependenciesRunFacet = JobDependenciesRunFacetSchema.JobDependenciesRunFacet;

export namespace JobTypeJobFacetSchema {
  export type JobTypeJobFacet = (CoreJobFacet & {
    processingType: string;
    integration: string;
    jobType?: string;
    emissionPattern?: {
      eventTrigger: string;
      eventContentMode: string;
      windowDuration?: number;
      [property: string]: JsonValue | undefined;
    };
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type JobTypeJobFacet = JobTypeJobFacetSchema.JobTypeJobFacet;

export namespace LifecycleStateChangeDatasetFacetSchema {
  export type LifecycleStateChangeDatasetFacet = (CoreDatasetFacet & {
    lifecycleStateChange: "ALTER" | "CREATE" | "DROP" | "OVERWRITE" | "RENAME" | "TRUNCATE";
    previousIdentifier?: {
      name: string;
      namespace: string;
      [property: string]: JsonValue | undefined;
    };
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type LifecycleStateChangeDatasetFacet = LifecycleStateChangeDatasetFacetSchema.LifecycleStateChangeDatasetFacet;

export namespace LineageFacetSchema {
  export type LineageDatasetFacet = (CoreDatasetFacet & {
    inputs?: Array<LineageInput>;
    fields?: {
      [property: string]: LineageFieldEntry;
    };
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
  export type LineageJobFacet = (CoreJobFacet & {
    entries: Array<LineageEntry>;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
  export type LineageEntry = LineageDatasetEntry | LineageJobEntry;
  export type LineageDatasetEntry = {
    namespace: string;
    name: string;
    type: "DATASET";
    inputs?: Array<LineageInput>;
    fields?: {
      [property: string]: LineageFieldEntry;
    };
    [property: string]: JsonValue | undefined;
  };
  export type LineageJobEntry = (({
    namespace?: string;
    name?: string;
    type: "JOB";
    runId?: string;
    inputs?: Array<LineageInput>;
    [property: string]: JsonValue | undefined;
  }) & (
    { namespace?: never } | {
      namespace: string;
      name: string;
    }
  )) & (
    { name?: never } | {
      name: string;
      namespace: string;
    }
  );
  export type LineageInput = LineageDatasetInput | LineageJobInput;
  export type LineageDatasetInput = {
    namespace: string;
    name: string;
    type: "DATASET";
    field?: string;
    transformations?: Array<LineageTransformation>;
    [property: string]: JsonValue | undefined;
  };
  export type LineageJobInput = (({
    namespace?: string;
    name?: string;
    type: "JOB";
    runId?: string;
    transformations?: Array<LineageTransformation>;
    [property: string]: JsonValue | undefined;
  }) & (
    { namespace?: never } | {
      namespace: string;
      name: string;
    }
  )) & (
    { name?: never } | {
      name: string;
      namespace: string;
    }
  );
  export type LineageFieldEntry = {
    inputs: Array<LineageInput>;
    [property: string]: JsonValue | undefined;
  };
  export type LineageTransformation = {
    type: string;
    subtype?: string;
    description?: string;
    masking?: boolean;
    [property: string]: JsonValue | undefined;
  };
}

export type LineageDatasetFacet = LineageFacetSchema.LineageDatasetFacet;
export type LineageJobFacet = LineageFacetSchema.LineageJobFacet;

export namespace NominalTimeRunFacetSchema {
  export type NominalTimeRunFacet = (CoreRunFacet & {
    nominalStartTime: string;
    nominalEndTime?: string;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type NominalTimeRunFacet = NominalTimeRunFacetSchema.NominalTimeRunFacet;

export namespace OutputStatisticsOutputDatasetFacetSchema {
  export type OutputStatisticsOutputDatasetFacet = CoreOutputDatasetFacet & {
    rowCount?: number;
    size?: number;
    fileCount?: number;
    [property: string]: JsonValue | undefined;
  };
}

export type OutputStatisticsOutputDatasetFacet = OutputStatisticsOutputDatasetFacetSchema.OutputStatisticsOutputDatasetFacet;

export namespace OwnershipDatasetFacetSchema {
  export type OwnershipDatasetFacet = (CoreDatasetFacet & {
    owners?: Array<{
      name: string;
      type?: string;
      [property: string]: JsonValue | undefined;
    }>;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type OwnershipDatasetFacet = OwnershipDatasetFacetSchema.OwnershipDatasetFacet;

export namespace OwnershipJobFacetSchema {
  export type OwnershipJobFacet = (CoreJobFacet & {
    owners?: Array<{
      name: string;
      type?: string;
      [property: string]: JsonValue | undefined;
    }>;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type OwnershipJobFacet = OwnershipJobFacetSchema.OwnershipJobFacet;

export namespace ParentJobFacetSchema {
  export type ParentJobFacetJob = {
    namespace: string;
    name: string;
    facets?: ({
      [property: string]: CoreJobFacet;
    }) & ({
      [property: string]: JsonValue | undefined;
    });
    [property: string]: JsonValue | undefined;
  };
  export type ParentJobFacetRoot = {
    job: ParentJobFacetJob;
    [property: string]: JsonValue | undefined;
  };
  export type ParentJobFacet = (CoreJobFacet & {
    job: ParentJobFacetJob;
    root?: ParentJobFacetRoot;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type ParentJobFacet = ParentJobFacetSchema.ParentJobFacet;

export namespace ParentRunFacetSchema {
  export type RootRun = {
    runId: string;
    facets?: ({
      [property: string]: CoreRunFacet;
    }) & ({
      [property: string]: JsonValue | undefined;
    });
    [property: string]: JsonValue | undefined;
  };
  export type RootJob = {
    namespace: string;
    name: string;
    facets?: ({
      [property: string]: CoreJobFacet;
    }) & ({
      [property: string]: JsonValue | undefined;
    });
    [property: string]: JsonValue | undefined;
  };
  export type ParentRunFacet = (CoreRunFacet & {
    run: {
      runId: string;
      facets?: ({
        [property: string]: CoreRunFacet;
      }) & ({
        [property: string]: JsonValue | undefined;
      });
      [property: string]: JsonValue | undefined;
    };
    job: {
      namespace: string;
      name: string;
      facets?: ({
        [property: string]: CoreJobFacet;
      }) & ({
        [property: string]: JsonValue | undefined;
      });
      [property: string]: JsonValue | undefined;
    };
    root?: {
      run: RootRun;
      job: RootJob;
      [property: string]: JsonValue | undefined;
    };
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type ParentRunFacet = ParentRunFacetSchema.ParentRunFacet;

export namespace ProcessingEngineRunFacetSchema {
  export type ProcessingEngineRunFacet = (CoreRunFacet & {
    version: string;
    name?: string;
    openlineageAdapterVersion?: string;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type ProcessingEngineRunFacet = ProcessingEngineRunFacetSchema.ProcessingEngineRunFacet;

export namespace SQLJobFacetSchema {
  export type SQLJobFacet = (CoreJobFacet & {
    query: string;
    dialect?: string;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type SQLJobFacet = SQLJobFacetSchema.SQLJobFacet;

export namespace SchemaDatasetFacetSchema {
  export type SchemaDatasetFacetFields = {
    name: string;
    type?: string;
    description?: string;
    ordinal_position?: number;
    fields?: Array<SchemaDatasetFacetFields>;
    [property: string]: JsonValue | undefined;
  };
  export type SchemaDatasetFacet = (CoreDatasetFacet & {
    fields?: Array<SchemaDatasetFacetFields>;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type SchemaDatasetFacet = SchemaDatasetFacetSchema.SchemaDatasetFacet;

export namespace SourceCodeJobFacetSchema {
  export type SourceCodeJobFacet = (CoreJobFacet & {
    language: string;
    sourceCode: string;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type SourceCodeJobFacet = SourceCodeJobFacetSchema.SourceCodeJobFacet;

export namespace SourceCodeLocationJobFacetSchema {
  export type SourceCodeLocationJobFacet = (CoreJobFacet & {
    type: string;
    url: string;
    repoUrl?: string;
    path?: string;
    version?: string;
    tag?: string;
    branch?: string;
    pullRequestNumber?: string;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type SourceCodeLocationJobFacet = SourceCodeLocationJobFacetSchema.SourceCodeLocationJobFacet;

export namespace StorageDatasetFacetSchema {
  export type StorageDatasetFacet = (CoreDatasetFacet & {
    storageLayer: string;
    fileFormat?: string;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type StorageDatasetFacet = StorageDatasetFacetSchema.StorageDatasetFacet;

export namespace SymlinksDatasetFacetSchema {
  export type SymlinksDatasetFacet = (CoreDatasetFacet & {
    identifiers?: Array<{
      namespace: string;
      name: string;
      type: string;
      [property: string]: JsonValue | undefined;
    }>;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type SymlinksDatasetFacet = SymlinksDatasetFacetSchema.SymlinksDatasetFacet;

export namespace TagsDatasetFacetSchema {
  export type TagsDatasetFacetFields = {
    key: string;
    value: string;
    source?: string;
    field?: string;
    [property: string]: JsonValue | undefined;
  };
  export type TagsDatasetFacet = (CoreDatasetFacet & {
    tags?: Array<TagsDatasetFacetFields>;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type TagsDatasetFacet = TagsDatasetFacetSchema.TagsDatasetFacet;

export namespace TagsJobFacetSchema {
  export type TagsJobFacetFields = {
    key: string;
    value: string;
    source?: string;
    [property: string]: JsonValue | undefined;
  };
  export type TagsJobFacet = (CoreJobFacet & {
    tags?: Array<TagsJobFacetFields>;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type TagsJobFacet = TagsJobFacetSchema.TagsJobFacet;

export namespace TagsRunFacetSchema {
  export type TagsRunFacetFields = {
    key: string;
    value: string;
    source?: string;
    [property: string]: JsonValue | undefined;
  };
  export type TagsRunFacet = (CoreRunFacet & {
    tags?: Array<TagsRunFacetFields>;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
}

export type TagsRunFacet = TagsRunFacetSchema.TagsRunFacet;

export namespace TestRunFacetSchema {
  export type TestRunFacet = (CoreRunFacet & {
    tests: Array<TestExecution>;
    [property: string]: JsonValue | undefined;
  }) & ({
    [property: string]: JsonValue | undefined;
  });
  export type TestExecution = {
    name: string;
    status: string;
    severity?: string;
    type?: string;
    description?: string;
    expected?: string;
    actual?: string;
    content?: string;
    contentType?: string;
    params?: {
      [property: string]: JsonValue | undefined;
    };
    [property: string]: JsonValue | undefined;
  };
}

export type TestRunFacet = TestRunFacetSchema.TestRunFacet;

export namespace EnvironmentVariablesRunFacetSchema {
  export type EnvironmentVariablesRunFacetInput = object & ({
    environmentVariables: Array<EnvironmentVariable>;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace ErrorMessageRunFacetSchema {
  export type ErrorMessageRunFacetInput = object & ({
    message: string;
    programmingLanguage: string;
    stackTrace?: string;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace ExecutionParametersRunFacetSchema {
  export type ExecutionParametersRunFacetInput = object & ({
    parameters?: Array<ExecutionParameter>;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace ExternalQueryRunFacetSchema {
  export type ExternalQueryRunFacetInput = object & ({
    externalQueryId: string;
    source: string;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace ExtractionErrorRunFacetSchema {
  export type ExtractionErrorRunFacetInput = object & ({
    totalTasks: number;
    failedTasks: number;
    errors: Array<{
      errorMessage: string;
      stackTrace?: string;
      task?: string;
      taskNumber?: number;
      [property: string]: JsonValue | undefined;
    }>;
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace JobDependenciesRunFacetSchema {
  export type JobDependenciesRunFacetInput = object & ({
    upstream?: Array<JobDependency>;
    downstream?: Array<JobDependency>;
    trigger_rule?: string;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace NominalTimeRunFacetSchema {
  export type NominalTimeRunFacetInput = object & ({
    nominalStartTime: string;
    nominalEndTime?: string;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace ParentRunFacetSchema {
  export type ParentRunFacetInput = object & ({
    run: {
      runId: string;
      facets?: ({
        [property: string]: CoreRunFacet;
      }) & ({
        [property: string]: JsonValue | undefined;
      });
      [property: string]: JsonValue | undefined;
    };
    job: {
      namespace: string;
      name: string;
      facets?: ({
        [property: string]: CoreJobFacet;
      }) & ({
        [property: string]: JsonValue | undefined;
      });
      [property: string]: JsonValue | undefined;
    };
    root?: {
      run: RootRun;
      job: RootJob;
      [property: string]: JsonValue | undefined;
    };
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace ProcessingEngineRunFacetSchema {
  export type ProcessingEngineRunFacetInput = object & ({
    version: string;
    name?: string;
    openlineageAdapterVersion?: string;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace TagsRunFacetSchema {
  export type TagsRunFacetInput = object & ({
    tags?: Array<TagsRunFacetFields>;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace TestRunFacetSchema {
  export type TestRunFacetInput = object & ({
    tests: Array<TestExecution>;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace DocumentationJobFacetSchema {
  export type DocumentationJobFacetInput = Pick<CoreJobFacet, "_deleted"> & ({
    description: string;
    contentType?: string;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace JobTypeJobFacetSchema {
  export type JobTypeJobFacetInput = Pick<CoreJobFacet, "_deleted"> & ({
    processingType: string;
    integration: string;
    jobType?: string;
    emissionPattern?: {
      eventTrigger: string;
      eventContentMode: string;
      windowDuration?: number;
      [property: string]: JsonValue | undefined;
    };
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace LineageFacetSchema {
  export type LineageJobFacetInput = Pick<CoreJobFacet, "_deleted"> & ({
    entries: Array<LineageEntry>;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace OwnershipJobFacetSchema {
  export type OwnershipJobFacetInput = Pick<CoreJobFacet, "_deleted"> & ({
    owners?: Array<{
      name: string;
      type?: string;
      [property: string]: JsonValue | undefined;
    }>;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace ParentJobFacetSchema {
  export type ParentJobFacetInput = Pick<CoreJobFacet, "_deleted"> & ({
    job: ParentJobFacetJob;
    root?: ParentJobFacetRoot;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace SQLJobFacetSchema {
  export type SQLJobFacetInput = Pick<CoreJobFacet, "_deleted"> & ({
    query: string;
    dialect?: string;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace SourceCodeJobFacetSchema {
  export type SourceCodeJobFacetInput = Pick<CoreJobFacet, "_deleted"> & ({
    language: string;
    sourceCode: string;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace SourceCodeLocationJobFacetSchema {
  export type SourceCodeLocationJobFacetInput = Pick<CoreJobFacet, "_deleted"> & ({
    type: string;
    url: string;
    repoUrl?: string;
    path?: string;
    version?: string;
    tag?: string;
    branch?: string;
    pullRequestNumber?: string;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace TagsJobFacetSchema {
  export type TagsJobFacetInput = Pick<CoreJobFacet, "_deleted"> & ({
    tags?: Array<TagsJobFacetFields>;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace CatalogDatasetFacetSchema {
  export type CatalogDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    framework: string;
    type: string;
    name: string;
    metadataUri?: string;
    warehouseUri?: string;
    source?: string;
    catalogProperties?: {
      [property: string]: string;
    };
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace ColumnLineageDatasetFacetSchema {
  export type ColumnLineageDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    fields: {
      [property: string]: {
        inputFields: Array<InputField>;
        transformationDescription?: string;
        transformationType?: string;
        [property: string]: JsonValue | undefined;
      };
    };
    dataset?: Array<InputField>;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace DataQualityMetricsDatasetFacetSchema {
  export type DataQualityMetricsDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    rowCount?: number;
    bytes?: number;
    fileCount?: number;
    lastUpdated?: string;
    captureDate?: string;
    columnMetrics: {
      [property: string]: {
        nullCount?: number;
        distinctCount?: number;
        sum?: number;
        count?: number;
        min?: number;
        max?: number;
        quantiles?: {
          [property: string]: number;
        };
        [property: string]: JsonValue | undefined;
      };
    };
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace DatasetTypeDatasetFacetSchema {
  export type DatasetTypeDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    datasetType: string;
    subType?: string;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace DatasetVersionDatasetFacetSchema {
  export type DatasetVersionDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    datasetVersion: string;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace DatasourceDatasetFacetSchema {
  export type DatasourceDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    name?: string;
    uri?: string;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace DocumentationDatasetFacetSchema {
  export type DocumentationDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    description: string;
    contentType?: string;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace HierarchyDatasetFacetSchema {
  export type HierarchyDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    hierarchy: Array<HierarchyDatasetFacetLevel>;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace LifecycleStateChangeDatasetFacetSchema {
  export type LifecycleStateChangeDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    lifecycleStateChange: "ALTER" | "CREATE" | "DROP" | "OVERWRITE" | "RENAME" | "TRUNCATE";
    previousIdentifier?: {
      name: string;
      namespace: string;
      [property: string]: JsonValue | undefined;
    };
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace LineageFacetSchema {
  export type LineageDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    inputs?: Array<LineageInput>;
    fields?: {
      [property: string]: LineageFieldEntry;
    };
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace OwnershipDatasetFacetSchema {
  export type OwnershipDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    owners?: Array<{
      name: string;
      type?: string;
      [property: string]: JsonValue | undefined;
    }>;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace SchemaDatasetFacetSchema {
  export type SchemaDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    fields?: Array<SchemaDatasetFacetFields>;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace StorageDatasetFacetSchema {
  export type StorageDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    storageLayer: string;
    fileFormat?: string;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace SymlinksDatasetFacetSchema {
  export type SymlinksDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    identifiers?: Array<{
      namespace: string;
      name: string;
      type: string;
      [property: string]: JsonValue | undefined;
    }>;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace TagsDatasetFacetSchema {
  export type TagsDatasetFacetInput = Pick<CoreDatasetFacet, "_deleted"> & ({
    tags?: Array<TagsDatasetFacetFields>;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace DataQualityAssertionsDatasetFacetSchema {
  export type DataQualityAssertionsDatasetFacetInput = object & ({
    assertions: Array<{
      assertion: string;
      success: boolean;
      column?: string;
      severity?: string;
      name?: string;
      description?: string;
      expected?: string;
      actual?: string;
      content?: string;
      contentType?: string;
      params?: {
        [property: string]: JsonValue | undefined;
      };
      status?: string;
      [property: string]: JsonValue | undefined;
    }>;
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace DataQualityMetricsInputDatasetFacetSchema {
  export type DataQualityMetricsInputDatasetFacetInput = object & ({
    rowCount?: number;
    bytes?: number;
    fileCount?: number;
    lastUpdated?: string;
    columnMetrics: {
      [property: string]: {
        nullCount?: number;
        distinctCount?: number;
        sum?: number;
        count?: number;
        min?: number;
        max?: number;
        quantiles?: {
          [property: string]: number;
        };
        [property: string]: JsonValue | undefined;
      };
    };
    [property: string]: JsonValue | undefined;
  } & {
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace InputStatisticsInputDatasetFacetSchema {
  export type InputStatisticsInputDatasetFacetInput = object & ({
    rowCount?: number;
    size?: number;
    fileCount?: number;
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace BaseSubsetDatasetFacetSchema {
  export type InputSubsetInputDatasetFacetInput = object & ({
    inputCondition: BaseSubsetCondition;
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace OutputStatisticsOutputDatasetFacetSchema {
  export type OutputStatisticsOutputDatasetFacetInput = object & ({
    rowCount?: number;
    size?: number;
    fileCount?: number;
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export namespace BaseSubsetDatasetFacetSchema {
  export type OutputSubsetOutputDatasetFacetInput = object & ({
    outputCondition: BaseSubsetCondition;
    [property: string]: JsonValue | undefined;
  }) & { _producer?: never; _schemaURL?: never };
}

export interface StandardRunFacetTypes {
  environmentVariables: EnvironmentVariablesRunFacet;
  errorMessage: ErrorMessageRunFacet;
  executionParameters: ExecutionParametersRunFacet;
  externalQuery: ExternalQueryRunFacet;
  extractionError: ExtractionErrorRunFacet;
  jobDependencies: JobDependenciesRunFacet;
  nominalTime: NominalTimeRunFacet;
  parent: ParentRunFacet;
  processing_engine: ProcessingEngineRunFacet;
  tags: TagsRunFacet;
  test: TestRunFacet;
}

export interface StandardRunFacetTypesInput {
  environmentVariables: EnvironmentVariablesRunFacetSchema.EnvironmentVariablesRunFacetInput;
  errorMessage: ErrorMessageRunFacetSchema.ErrorMessageRunFacetInput;
  executionParameters: ExecutionParametersRunFacetSchema.ExecutionParametersRunFacetInput;
  externalQuery: ExternalQueryRunFacetSchema.ExternalQueryRunFacetInput;
  extractionError: ExtractionErrorRunFacetSchema.ExtractionErrorRunFacetInput;
  jobDependencies: JobDependenciesRunFacetSchema.JobDependenciesRunFacetInput;
  nominalTime: NominalTimeRunFacetSchema.NominalTimeRunFacetInput;
  parent: ParentRunFacetSchema.ParentRunFacetInput;
  processing_engine: ProcessingEngineRunFacetSchema.ProcessingEngineRunFacetInput;
  tags: TagsRunFacetSchema.TagsRunFacetInput;
  test: TestRunFacetSchema.TestRunFacetInput;
}

export type RunFacets = Partial<StandardRunFacetTypes> & Record<string, CoreRunFacet | undefined>;

export interface StandardJobFacetTypes {
  documentation: DocumentationJobFacet;
  jobType: JobTypeJobFacet;
  lineage: LineageJobFacet;
  ownership: OwnershipJobFacet;
  parent: ParentJobFacet;
  sql: SQLJobFacet;
  sourceCode: SourceCodeJobFacet;
  sourceCodeLocation: SourceCodeLocationJobFacet;
  tags: TagsJobFacet;
}

export interface StandardJobFacetTypesInput {
  documentation: DocumentationJobFacetSchema.DocumentationJobFacetInput;
  jobType: JobTypeJobFacetSchema.JobTypeJobFacetInput;
  lineage: LineageFacetSchema.LineageJobFacetInput;
  ownership: OwnershipJobFacetSchema.OwnershipJobFacetInput;
  parent: ParentJobFacetSchema.ParentJobFacetInput;
  sql: SQLJobFacetSchema.SQLJobFacetInput;
  sourceCode: SourceCodeJobFacetSchema.SourceCodeJobFacetInput;
  sourceCodeLocation: SourceCodeLocationJobFacetSchema.SourceCodeLocationJobFacetInput;
  tags: TagsJobFacetSchema.TagsJobFacetInput;
}

export type JobFacets = Partial<StandardJobFacetTypes> & Record<string, CoreJobFacet | undefined>;

export interface StandardDatasetFacetTypes {
  catalog: CatalogDatasetFacet;
  columnLineage: ColumnLineageDatasetFacet;
  dataQualityMetrics: DataQualityMetricsDatasetFacet;
  datasetType: DatasetTypeDatasetFacet;
  version: DatasetVersionDatasetFacet;
  dataSource: DatasourceDatasetFacet;
  documentation: DocumentationDatasetFacet;
  hierarchy: HierarchyDatasetFacet;
  lifecycleStateChange: LifecycleStateChangeDatasetFacet;
  lineage: LineageDatasetFacet;
  ownership: OwnershipDatasetFacet;
  schema: SchemaDatasetFacet;
  storage: StorageDatasetFacet;
  symlinks: SymlinksDatasetFacet;
  tags: TagsDatasetFacet;
}

export interface StandardDatasetFacetTypesInput {
  catalog: CatalogDatasetFacetSchema.CatalogDatasetFacetInput;
  columnLineage: ColumnLineageDatasetFacetSchema.ColumnLineageDatasetFacetInput;
  dataQualityMetrics: DataQualityMetricsDatasetFacetSchema.DataQualityMetricsDatasetFacetInput;
  datasetType: DatasetTypeDatasetFacetSchema.DatasetTypeDatasetFacetInput;
  version: DatasetVersionDatasetFacetSchema.DatasetVersionDatasetFacetInput;
  dataSource: DatasourceDatasetFacetSchema.DatasourceDatasetFacetInput;
  documentation: DocumentationDatasetFacetSchema.DocumentationDatasetFacetInput;
  hierarchy: HierarchyDatasetFacetSchema.HierarchyDatasetFacetInput;
  lifecycleStateChange: LifecycleStateChangeDatasetFacetSchema.LifecycleStateChangeDatasetFacetInput;
  lineage: LineageFacetSchema.LineageDatasetFacetInput;
  ownership: OwnershipDatasetFacetSchema.OwnershipDatasetFacetInput;
  schema: SchemaDatasetFacetSchema.SchemaDatasetFacetInput;
  storage: StorageDatasetFacetSchema.StorageDatasetFacetInput;
  symlinks: SymlinksDatasetFacetSchema.SymlinksDatasetFacetInput;
  tags: TagsDatasetFacetSchema.TagsDatasetFacetInput;
}

export type DatasetFacets = Partial<StandardDatasetFacetTypes> & Record<string, CoreDatasetFacet | undefined>;

export interface StandardInputDatasetFacetTypes {
  dataQualityAssertions: DataQualityAssertionsDatasetFacet;
  dataQualityMetrics: DataQualityMetricsInputDatasetFacet;
  inputStatistics: InputStatisticsInputDatasetFacet;
  subset: InputSubsetInputDatasetFacet;
}

export interface StandardInputDatasetFacetTypesInput {
  dataQualityAssertions: DataQualityAssertionsDatasetFacetSchema.DataQualityAssertionsDatasetFacetInput;
  dataQualityMetrics: DataQualityMetricsInputDatasetFacetSchema.DataQualityMetricsInputDatasetFacetInput;
  inputStatistics: InputStatisticsInputDatasetFacetSchema.InputStatisticsInputDatasetFacetInput;
  subset: BaseSubsetDatasetFacetSchema.InputSubsetInputDatasetFacetInput;
}

export type InputDatasetFacets = Partial<StandardInputDatasetFacetTypes> & Record<string, CoreInputDatasetFacet | undefined>;

export interface StandardOutputDatasetFacetTypes {
  outputStatistics: OutputStatisticsOutputDatasetFacet;
  subset: OutputSubsetOutputDatasetFacet;
}

export interface StandardOutputDatasetFacetTypesInput {
  outputStatistics: OutputStatisticsOutputDatasetFacetSchema.OutputStatisticsOutputDatasetFacetInput;
  subset: BaseSubsetDatasetFacetSchema.OutputSubsetOutputDatasetFacetInput;
}

export type OutputDatasetFacets = Partial<StandardOutputDatasetFacetTypes> & Record<string, CoreOutputDatasetFacet | undefined>;

export interface StandardFacetTypes {
  run: StandardRunFacetTypes;
  job: StandardJobFacetTypes;
  dataset: StandardDatasetFacetTypes;
  input: StandardInputDatasetFacetTypes;
  output: StandardOutputDatasetFacetTypes;
}

export interface StandardFacetInputTypes {
  run: StandardRunFacetTypesInput;
  job: StandardJobFacetTypesInput;
  dataset: StandardDatasetFacetTypesInput;
  input: StandardInputDatasetFacetTypesInput;
  output: StandardOutputDatasetFacetTypesInput;
}

export const STANDARD_FACET_SCHEMA_URLS = Object.freeze({
  run: Object.freeze({
    environmentVariables: "https://openlineage.io/spec/facets/1-0-0/EnvironmentVariablesRunFacet.json#/$defs/EnvironmentVariablesRunFacet",
    errorMessage: "https://openlineage.io/spec/facets/1-0-1/ErrorMessageRunFacet.json#/$defs/ErrorMessageRunFacet",
    executionParameters: "https://openlineage.io/spec/facets/1-0-0/ExecutionParametersRunFacet.json#/$defs/ExecutionParametersRunFacet",
    externalQuery: "https://openlineage.io/spec/facets/1-0-2/ExternalQueryRunFacet.json#/$defs/ExternalQueryRunFacet",
    extractionError: "https://openlineage.io/spec/facets/1-1-2/ExtractionErrorRunFacet.json#/$defs/ExtractionErrorRunFacet",
    jobDependencies: "https://openlineage.io/spec/facets/1-0-1/JobDependenciesRunFacet.json#/$defs/JobDependenciesRunFacet",
    nominalTime: "https://openlineage.io/spec/facets/1-0-1/NominalTimeRunFacet.json#/$defs/NominalTimeRunFacet",
    parent: "https://openlineage.io/spec/facets/1-2-0/ParentRunFacet.json#/$defs/ParentRunFacet",
    processing_engine: "https://openlineage.io/spec/facets/1-1-1/ProcessingEngineRunFacet.json#/$defs/ProcessingEngineRunFacet",
    tags: "https://openlineage.io/spec/facets/1-0-0/TagsRunFacet.json#/$defs/TagsRunFacet",
    test: "https://openlineage.io/spec/facets/1-0-2/TestRunFacet.json#/$defs/TestRunFacet",
  }),
  job: Object.freeze({
    documentation: "https://openlineage.io/spec/facets/1-1-0/DocumentationJobFacet.json#/$defs/DocumentationJobFacet",
    jobType: "https://openlineage.io/spec/facets/2-0-4/JobTypeJobFacet.json#/$defs/JobTypeJobFacet",
    lineage: "https://openlineage.io/spec/facets/1-0-0/LineageFacet.json#/$defs/LineageJobFacet",
    ownership: "https://openlineage.io/spec/facets/1-0-1/OwnershipJobFacet.json#/$defs/OwnershipJobFacet",
    parent: "https://openlineage.io/spec/facets/1-0-0/ParentJobFacet.json#/$defs/ParentJobFacet",
    sql: "https://openlineage.io/spec/facets/1-1-0/SQLJobFacet.json#/$defs/SQLJobFacet",
    sourceCode: "https://openlineage.io/spec/facets/1-0-1/SourceCodeJobFacet.json#/$defs/SourceCodeJobFacet",
    sourceCodeLocation: "https://openlineage.io/spec/facets/1-1-0/SourceCodeLocationJobFacet.json#/$defs/SourceCodeLocationJobFacet",
    tags: "https://openlineage.io/spec/facets/1-0-0/TagsJobFacet.json#/$defs/TagsJobFacet",
  }),
  dataset: Object.freeze({
    catalog: "https://openlineage.io/spec/facets/1-1-0/CatalogDatasetFacet.json#/$defs/CatalogDatasetFacet",
    columnLineage: "https://openlineage.io/spec/facets/1-2-0/ColumnLineageDatasetFacet.json#/$defs/ColumnLineageDatasetFacet",
    dataQualityMetrics: "https://openlineage.io/spec/facets/1-0-1/DataQualityMetricsDatasetFacet.json#/$defs/DataQualityMetricsDatasetFacet",
    datasetType: "https://openlineage.io/spec/facets/1-0-1/DatasetTypeDatasetFacet.json#/$defs/DatasetTypeDatasetFacet",
    version: "https://openlineage.io/spec/facets/1-0-1/DatasetVersionDatasetFacet.json#/$defs/DatasetVersionDatasetFacet",
    dataSource: "https://openlineage.io/spec/facets/1-0-1/DatasourceDatasetFacet.json#/$defs/DatasourceDatasetFacet",
    documentation: "https://openlineage.io/spec/facets/1-1-0/DocumentationDatasetFacet.json#/$defs/DocumentationDatasetFacet",
    hierarchy: "https://openlineage.io/spec/facets/1-0-0/HierarchyDatasetFacet.json#/$defs/HierarchyDatasetFacet",
    lifecycleStateChange: "https://openlineage.io/spec/facets/1-0-1/LifecycleStateChangeDatasetFacet.json#/$defs/LifecycleStateChangeDatasetFacet",
    lineage: "https://openlineage.io/spec/facets/1-0-0/LineageFacet.json#/$defs/LineageDatasetFacet",
    ownership: "https://openlineage.io/spec/facets/1-0-1/OwnershipDatasetFacet.json#/$defs/OwnershipDatasetFacet",
    schema: "https://openlineage.io/spec/facets/1-2-0/SchemaDatasetFacet.json#/$defs/SchemaDatasetFacet",
    storage: "https://openlineage.io/spec/facets/1-0-1/StorageDatasetFacet.json#/$defs/StorageDatasetFacet",
    symlinks: "https://openlineage.io/spec/facets/1-0-1/SymlinksDatasetFacet.json#/$defs/SymlinksDatasetFacet",
    tags: "https://openlineage.io/spec/facets/1-0-0/TagsDatasetFacet.json#/$defs/TagsDatasetFacet",
  }),
  input: Object.freeze({
    dataQualityAssertions: "https://openlineage.io/spec/facets/1-2-0/DataQualityAssertionsDatasetFacet.json#/$defs/DataQualityAssertionsDatasetFacet",
    dataQualityMetrics: "https://openlineage.io/spec/facets/1-0-3/DataQualityMetricsInputDatasetFacet.json#/$defs/DataQualityMetricsInputDatasetFacet",
    inputStatistics: "https://openlineage.io/spec/facets/1-0-0/InputStatisticsInputDatasetFacet.json#/$defs/InputStatisticsInputDatasetFacet",
    subset: "https://openlineage.io/spec/facets/1-0-0/BaseSubsetDatasetFacet.json#/$defs/InputSubsetInputDatasetFacet",
  }),
  output: Object.freeze({
    outputStatistics: "https://openlineage.io/spec/facets/1-0-2/OutputStatisticsOutputDatasetFacet.json#/$defs/OutputStatisticsOutputDatasetFacet",
    subset: "https://openlineage.io/spec/facets/1-0-0/BaseSubsetDatasetFacet.json#/$defs/OutputSubsetOutputDatasetFacet",
  }),
} as const);

export type AnyStandardFacet =
  | CatalogDatasetFacet
  | ColumnLineageDatasetFacet
  | DataQualityAssertionsDatasetFacet
  | DataQualityMetricsDatasetFacet
  | DataQualityMetricsInputDatasetFacet
  | DatasetTypeDatasetFacet
  | DatasetVersionDatasetFacet
  | DatasourceDatasetFacet
  | DocumentationDatasetFacet
  | DocumentationJobFacet
  | EnvironmentVariablesRunFacet
  | ErrorMessageRunFacet
  | ExecutionParametersRunFacet
  | ExternalQueryRunFacet
  | ExtractionErrorRunFacet
  | HierarchyDatasetFacet
  | InputStatisticsInputDatasetFacet
  | InputSubsetInputDatasetFacet
  | JobDependenciesRunFacet
  | JobTypeJobFacet
  | LifecycleStateChangeDatasetFacet
  | LineageDatasetFacet
  | LineageJobFacet
  | NominalTimeRunFacet
  | OutputStatisticsOutputDatasetFacet
  | OutputSubsetOutputDatasetFacet
  | OwnershipDatasetFacet
  | OwnershipJobFacet
  | ParentJobFacet
  | ParentRunFacet
  | ProcessingEngineRunFacet
  | SQLJobFacet
  | SchemaDatasetFacet
  | SourceCodeJobFacet
  | SourceCodeLocationJobFacet
  | StorageDatasetFacet
  | SymlinksDatasetFacet
  | TagsDatasetFacet
  | TagsJobFacet
  | TagsRunFacet
  | TestRunFacet;
