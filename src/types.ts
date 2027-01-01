import type {
  DatasetFacets,
  InputDatasetFacets,
  JobFacets,
  OutputDatasetFacets,
  RunFacets,
} from "./generated/facets.js";

export { OPENLINEAGE_SPEC_VERSION } from "./generated/spec-version.js";

export const RunState = Object.freeze({
  START: "START",
  RUNNING: "RUNNING",
  COMPLETE: "COMPLETE",
  ABORT: "ABORT",
  FAIL: "FAIL",
  OTHER: "OTHER",
} as const);

export const EventType = RunState;

export type RunState = (typeof RunState)[keyof typeof RunState];
export type EventType = RunState;

export interface Run {
  runId: string;
  facets?: RunFacets;
}

export interface Job {
  namespace: string;
  name: string;
  facets?: JobFacets;
}

export interface Dataset {
  namespace: string;
  name: string;
  facets?: DatasetFacets;
}

export interface InputDataset extends Dataset {
  inputFacets?: InputDatasetFacets;
}

export interface OutputDataset extends Dataset {
  outputFacets?: OutputDatasetFacets;
}

export interface BaseEvent {
  eventTime: string;
  producer: string;
  schemaURL: string;
}

export interface RunEvent<State extends RunState = RunState> extends BaseEvent {
  eventType: State;
  run: Run;
  job: Job;
  inputs?: InputDataset[];
  outputs?: OutputDataset[];
}

export interface JobEvent extends BaseEvent {
  job: Job;
  run?: never;
  inputs?: InputDataset[];
  outputs?: OutputDataset[];
}

export interface DatasetEvent extends BaseEvent {
  dataset: Dataset;
  job?: never;
  run?: never;
}

export type OpenLineageEvent = RunEvent | JobEvent | DatasetEvent;

export type EventTimestamp = string | Date;
