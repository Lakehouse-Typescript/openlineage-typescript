import type { BaseFacet } from "./base.js";
import {
  STANDARD_FACET_SCHEMA_URLS,
  type StandardFacetInputTypes,
  type StandardFacetTypes,
} from "./generated/facets.js";
import type {
  BaseEvent,
  DatasetEvent,
  EventTimestamp,
  JobEvent,
  RunEvent,
  RunState,
} from "./types.js";
import { OPENLINEAGE_SPEC_VERSION } from "./types.js";
import { assertValidOpenLineageEvent, OpenLineageValidationError } from './validation.js';

const SPEC_SCHEMA_ROOT = `https://openlineage.io/spec/${OPENLINEAGE_SPEC_VERSION.replaceAll(".", "-")}/OpenLineage.json#/$defs`;

export const RUN_EVENT_SCHEMA_URL = `${SPEC_SCHEMA_ROOT}/RunEvent`;
export const JOB_EVENT_SCHEMA_URL = `${SPEC_SCHEMA_ROOT}/JobEvent`;
export const DATASET_EVENT_SCHEMA_URL = `${SPEC_SCHEMA_ROOT}/DatasetEvent`;

export function createRunId(): string {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi) throw new Error("A Web Crypto API is required to generate a run ID.");
  if (typeof cryptoApi.randomUUID === "function") return cryptoApi.randomUUID();

  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export type EventFactoryInput<T extends BaseEvent> = Omit<T, "eventTime" | "schemaURL"> & {
  eventTime?: EventTimestamp;
  schemaURL?: string;
};

function eventTime(value: EventTimestamp | undefined): string {
  return value instanceof Date ? value.toISOString() : value ?? new Date().toISOString();
}

function baseEvent<T extends BaseEvent>(
  input: EventFactoryInput<T>,
  defaultSchemaURL: string,
  kind: 'run' | 'job' | 'dataset',
): T {
  const event = {
    ...input,
    eventTime: eventTime(input.eventTime),
    schemaURL: input.schemaURL ?? defaultSchemaURL,
  };
  assertValidOpenLineageEvent(event as unknown);
  const required = kind === 'run' ? ['run', 'job', 'eventType'] : [kind];
  const missing = required.find((key) => !Object.hasOwn(event, key));
  if (missing || (kind === 'job' && Object.hasOwn(event, 'run'))) {
    throw new OpenLineageValidationError([{
      path: missing ? `/${missing}` : '/run',
      keyword: missing ? 'required' : 'not',
      message: missing ? 'is required' : 'is not allowed',
    }]);
  }
  return event as T;
}

export function createRunEvent<State extends RunState>(input: EventFactoryInput<RunEvent<State>>): RunEvent<State> {
  return baseEvent<RunEvent<State>>(input, RUN_EVENT_SCHEMA_URL, 'run');
}

export function createJobEvent(input: EventFactoryInput<JobEvent>): JobEvent {
  return baseEvent(input, JOB_EVENT_SCHEMA_URL, 'job');
}

export function createDatasetEvent(input: EventFactoryInput<DatasetEvent>): DatasetEvent {
  return baseEvent(input, DATASET_EVENT_SCHEMA_URL, 'dataset');
}

export type FacetWithMetadata<T extends object> = T extends object
  ? Omit<T, "_producer" | "_schemaURL"> & BaseFacet
  : never;

export function withFacetMetadata<T extends object>(
  facet: T,
  producer: string,
  schemaURL: string,
): FacetWithMetadata<T> {
  return {
    ...facet,
    _producer: producer,
    _schemaURL: schemaURL,
  } as unknown as FacetWithMetadata<T>;
}

export function withStandardFacetMetadata<
  Entity extends keyof StandardFacetInputTypes & keyof StandardFacetTypes,
  Key extends keyof StandardFacetInputTypes[Entity] & keyof StandardFacetTypes[Entity] & string,
>(
  entity: Entity,
  key: Key,
  facet: StandardFacetInputTypes[Entity][Key] & object,
  producer: string,
): StandardFacetTypes[Entity][Key] {
  if (!Object.hasOwn(STANDARD_FACET_SCHEMA_URLS, entity)) {
    throw new RangeError(`Unknown standard ${entity} facet: ${key}`);
  }
  const urls = STANDARD_FACET_SCHEMA_URLS[entity] as Record<string, string>;
  if (!Object.hasOwn(urls, key)) {
    throw new RangeError(`Unknown standard ${entity} facet: ${key}`);
  }
  const schemaURL = urls[key];
  if (typeof schemaURL !== "string") {
    throw new RangeError(`Unknown standard ${entity} facet: ${key}`);
  }
  return withFacetMetadata(facet, producer, schemaURL) as StandardFacetTypes[Entity][Key];
}
