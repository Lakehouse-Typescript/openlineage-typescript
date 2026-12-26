import validators from './generated/event-validator.js';
import { OpenLineageTransportError } from './error-definitions.js';
import type { OpenLineageEvent } from './types.js';

export interface OpenLineageValidationIssue {
  readonly path: string;
  readonly keyword: string;
  readonly message: string;
}

export class OpenLineageValidationError extends OpenLineageTransportError {
  readonly issues: readonly OpenLineageValidationIssue[];

  constructor(issues: readonly OpenLineageValidationIssue[]) {
    const first = issues[0];
    super(`Invalid OpenLineage event${first ? ` at ${first.path || '/'} ${first.message}` : ''}.`);
    this.name = 'OpenLineageValidationError';
    this.issues = Object.freeze(issues.map((issue) => Object.freeze({ ...issue })));
  }
}

const { event: validateEvent, facets } = validators;

// Each bundled facet has its own versioned schema document. Resolve the
// document without a fragment and the legacy HTTP spelling locally too.
// Never infer a schema from a custom facet's key or fetch an arbitrary URL.
const facetSchemas = new Map(facets);
for (const [canonical, validate] of facets) {
  const document = canonical.split('#')[0]!;
  for (const url of [canonical, document, document + '#']) {
    facetSchemas.set(url, validate);
    facetSchemas.set(url.replace(/^https:/, 'http:'), validate);
  }
}

function metadataIssues(event: OpenLineageEvent): OpenLineageValidationIssue[] {
  const issues: OpenLineageValidationIssue[] = [];
  const checkFacets = (values: unknown, path: string) => {
    if (!values || typeof values !== 'object') return;
    for (const [key, facet] of Object.entries(values)) {
      const validate = facetSchemas.get(facet?._schemaURL);
      if (!validate || validate(facet)) continue;
      const pointer = key.replaceAll('~', '~0').replaceAll('/', '~1');
      for (const error of validate.errors ?? []) {
        issues.push({
          path: `${path}/${pointer}${error.instancePath}`,
          keyword: error.keyword, message: error.message ?? 'is invalid',
        });
      }
    }
  };
  const check = (entity: unknown, path: string) => {
    if (typeof entity !== 'object' || entity === null ||
        !('namespace' in entity) || typeof entity.namespace !== 'string') return;
    if ('facets' in entity) checkFacets(entity.facets, path + '/facets');
    if (entity.namespace.trim().length === 0) {
      issues.push({
        path: path + '/namespace', keyword: 'pattern', message: 'must contain a non-whitespace character',
      });
    }
  };
  if (event.run) checkFacets(event.run.facets, '/run/facets');
  if ('job' in event) check(event.job, '/job');
  if ('dataset' in event) check(event.dataset, '/dataset');
  if ('inputs' in event && Array.isArray(event.inputs)) {
    event.inputs.forEach((dataset, index) => {
      const path = `/inputs/${index}`;
      check(dataset, path);
      checkFacets(dataset?.inputFacets, path + '/inputFacets');
    });
  }
  if ('outputs' in event && Array.isArray(event.outputs)) {
    event.outputs.forEach((dataset, index) => {
      const path = `/outputs/${index}`;
      check(dataset, path);
      checkFacets(dataset?.outputFacets, path + '/outputFacets');
    });
  }
  return issues;
}

export function assertValidOpenLineageEvent(event: unknown): asserts event is OpenLineageEvent {
  if (validateEvent(event)) {
    const issues = metadataIssues(event as OpenLineageEvent);
    if (issues.length === 0) return;
    throw new OpenLineageValidationError(issues);
  }
  const issues = (validateEvent.errors ?? []).map((error) => ({
    path: error.instancePath, keyword: error.keyword, message: error.message ?? 'is invalid',
  }));
  throw new OpenLineageValidationError(issues);
}
