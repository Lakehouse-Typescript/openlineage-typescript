export type JsonPrimitive = string | number | boolean | null;

export type JsonValue = JsonPrimitive | readonly JsonValue[] | { readonly [key: string]: JsonValue | undefined };

export interface BaseFacet {
  _producer: string;
  _schemaURL: string;
  [property: string]: JsonValue | undefined;
}

export type CoreBaseFacet = BaseFacet;

export interface CoreRunFacet extends BaseFacet {}

export interface CoreJobFacet extends BaseFacet {
  _deleted?: boolean;
}

export interface CoreDatasetFacet extends BaseFacet {
  _deleted?: boolean;
}

export interface CoreInputDatasetFacet extends BaseFacet {}

export interface CoreOutputDatasetFacet extends BaseFacet {}
