import { createRunEvent } from "../dist/builders.js";

export function makeEvent(overrides = {}) {
  return createRunEvent({
    eventType: "START",
    producer: "https://example.com/producer",
    run: { runId: "00000000-0000-4000-8000-000000000001" },
    job: { namespace: "example", name: "job" },
    eventTime: "2026-01-02T03:04:05.000Z",
    ...overrides,
  });
}

export function fakeResponse(status, body = "", options = {}) {
  return {
    status,
    statusText: options.statusText ?? (status >= 400 ? "Bad Request" : "OK"),
    ok: options.ok ?? (status >= 200 && status < 300),
    text: options.text ?? (async () => body),
  };
}

export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
