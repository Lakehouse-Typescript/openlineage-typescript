import validateEvent from './generated/event-validator.js';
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

function namespaceIssues(event: OpenLineageEvent): OpenLineageValidationIssue[] {
  const issues: OpenLineageValidationIssue[] = [];
  const check = (entity: unknown, path: string) => {
    if (typeof entity !== 'object' || entity === null ||
        !('namespace' in entity) || typeof entity.namespace !== 'string') return;
    if (entity.namespace.trim().length === 0) {
      issues.push({
        path, keyword: 'pattern', message: 'must contain a non-whitespace character',
      });
    }
  };
  if ('job' in event) check(event.job, '/job/namespace');
  if ('dataset' in event) check(event.dataset, '/dataset/namespace');
  if ('inputs' in event && Array.isArray(event.inputs)) {
    event.inputs.forEach((dataset, index) => check(dataset, `/inputs/${index}/namespace`));
  }
  if ('outputs' in event && Array.isArray(event.outputs)) {
    event.outputs.forEach((dataset, index) => check(dataset, `/outputs/${index}/namespace`));
  }
  return issues;
}

export function assertValidOpenLineageEvent(event: unknown): asserts event is OpenLineageEvent {
  if (validateEvent(event)) {
    const issues = namespaceIssues(event as OpenLineageEvent);
    if (issues.length === 0) return;
    throw new OpenLineageValidationError(issues);
  }
  const issues = (validateEvent.errors ?? []).map((error) => ({
    path: error.instancePath, keyword: error.keyword, message: error.message ?? 'is invalid',
  }));
  throw new OpenLineageValidationError(issues);
}
