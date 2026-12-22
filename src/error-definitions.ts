export class OpenLineageTransportError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'OpenLineageTransportError';
  }
}
