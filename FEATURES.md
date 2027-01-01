# OpenLineage features

[Project overview](README.md) · [Quick start](README.md#quick-start) · [Guide](GUIDE.md)

## Describe pipeline activity

- Use run IDs and timestamps to connect run, job and dataset events. Include schema URLs so consumers can interpret each event.
- [Import dbt runs](GUIDE.md#import-dbt-runs) and follow model dependencies through ephemeral transformations.
- Attach standard or custom facets to describe job metadata and dataset properties.

## Deliver events

- Send one event or a batch through HTTP or supply a custom transport.
- Fan out the same event to multiple destinations with `CompositeTransport`.

## Handle partial delivery

- [Queue events in SQLite](README.md#save-events-for-delivery-after-a-restart) and resume each destination independently after a restart.
- Inspect completed and failed indexes to retry the remaining destinations.
- Bound the request queue, apply timeouts and cancel delivery through an abort signal.

[Create and send a run event](README.md#create-and-send-a-run-event) · [Standard and custom facets](README.md#standard-and-custom-facets) · [Retry a single destination](README.md#retry-a-single-destination)
