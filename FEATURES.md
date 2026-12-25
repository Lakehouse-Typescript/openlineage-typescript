# OpenLineage features

## Describe pipeline activity

- Create run, job and dataset events with timestamps, schema URLs and run IDs.
- Attach standard or custom facets to describe job metadata and dataset properties.

## Deliver events

- Send one event or a batch through HTTP or supply a custom transport.
- Fan out the same event to multiple destinations with `CompositeTransport`.

## Handle partial delivery

- Inspect completed and failed indexes to retry the remaining destinations.
- Bound the request queue, apply timeouts and cancel delivery through an abort signal.

[Create and send a run event](README.md#create-and-send-a-run-event) · [Standard and custom facets](README.md#standard-and-custom-facets) · [Retry a single destination](README.md#retry-a-single-destination)
