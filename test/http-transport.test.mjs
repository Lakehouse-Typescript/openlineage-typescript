import assert from "node:assert/strict";
import { test } from "node:test";
import { HttpTransport } from "../dist/http-transport.js";
import {
  OpenLineageAbortError,
  OpenLineageHttpError,
  OpenLineageTimeoutError,
  OpenLineageTransportError,
} from "../dist/transport.js";
import { deferred, fakeResponse, makeEvent } from "../test-support/events.mjs";

const batchSuccess = {
  status: "success",
  summary: { received: 1, successful: 1, failed: 0 },
};

function transport(fetch, options = {}) {
  return new HttpTransport({ url: "https://lineage.example", fetch, ...options });
}

test("HttpTransport validates base URLs, endpoint paths, and timeouts", () => {
  assert.throws(() => new HttpTransport({ url: "not a url", fetch: async () => fakeResponse(200) }), (error) => {
    assert.ok(error instanceof TypeError);
    assert.match(error.message, /Invalid OpenLineage base URL/);
    assert.ok(error.cause instanceof TypeError);
    return true;
  });
  assert.throws(() => new HttpTransport({ url: "ftp://lineage.example", fetch: async () => fakeResponse(200) }), /http or https/);
  assert.throws(() => new HttpTransport({
    url: "https://lineage.example",
    endpoint: "https://other.example/lineage",
    fetch: async () => fakeResponse(200),
  }), /relative paths/);
  assert.throws(() => new HttpTransport({
    url: "https://lineage.example",
    endpoint: "\\\\outside.example/lineage",
    fetch: async () => fakeResponse(200),
  }), /remain on the base URL origin/);

  for (const timeoutMs of [-1, Number.NaN, Number.POSITIVE_INFINITY, 2_147_483_648]) {
    assert.throws(() => new HttpTransport({
      url: "https://lineage.example",
      timeoutMs,
      fetch: async () => fakeResponse(200),
    }), RangeError);
  }
});

test("HttpTransport requires fetch in runtimes without a global implementation", () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  try {
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      enumerable: descriptor?.enumerable ?? true,
      writable: true,
      value: undefined,
    });
    assert.throws(() => new HttpTransport({ url: "https://lineage.example" }), /does not provide fetch/);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "fetch", descriptor);
    else delete globalThis.fetch;
  }
});

test("HttpTransport uses the runtime fetch implementation by default", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  let called = false;
  try {
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      enumerable: descriptor?.enumerable ?? true,
      writable: true,
      value: async () => {
        called = true;
        return fakeResponse(200);
      },
    });
    const http = new HttpTransport({ url: "https://lineage.example", timeoutMs: 0 });
    await http.emit(makeEvent());
    assert.equal(called, true);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "fetch", descriptor);
    else delete globalThis.fetch;
  }
});

test("HttpTransport appends endpoints and sends JSON with bearer authorization", async () => {
  let received;
  const http = new HttpTransport({
    url: "https://lineage.example/root///?discard=1#fragment",
    apiKey: "secret-token",
    fetch: async (url, options) => {
      received = [url, options];
      return fakeResponse(201);
    },
  });
  const event = makeEvent();
  await http.emit(event);
  assert.equal(received[0], "https://lineage.example/root/api/v1/lineage");
  assert.equal(received[1].method, "POST");
  assert.equal(received[1].headers.get("content-type"), "application/json");
  assert.equal(received[1].headers.get("authorization"), "Bearer secret-token");
  assert.deepEqual(JSON.parse(received[1].body), event);
  assert.ok(received[1].signal instanceof AbortSignal);
});

test("HttpTransport preserves caller headers and supports custom relative endpoints", async () => {
  let received;
  const http = new HttpTransport({
    url: "https://lineage.example/api",
    endpoint: "events",
    batchEndpoint: "bulk",
    apiKey: "ignored-token",
    headers: { authorization: "Basic explicit", "content-type": "application/json; charset=utf-8" },
    timeoutMs: 0,
    fetch: async (url, options) => {
      received = [url, options];
      return fakeResponse(200, JSON.stringify(batchSuccess));
    },
  });
  await http.emit(makeEvent());
  assert.equal(received[0], "https://lineage.example/api/events");
  assert.equal(received[1].headers.get("authorization"), "Basic explicit");
  assert.equal(received[1].headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(received[1].signal.aborted, false);
  await http.emitBatch([makeEvent()]);
  assert.equal(received[0], "https://lineage.example/api/bulk");

  const emptyApiKey = new HttpTransport({
    url: "https://lineage.example",
    apiKey: "",
    fetch: async (_url, options) => {
      received = [options];
      return fakeResponse(200);
    },
  });
  await emptyApiKey.emit(makeEvent());
  assert.equal(received[0].headers.has("authorization"), false);
});

test("HttpTransport accepts successful event responses without reading their bodies", async () => {
  let textCalls = 0;
  const http = transport(async () => fakeResponse(204, "", { text: async () => { textCalls += 1; return ""; } }));
  await http.emit(makeEvent());
  assert.equal(textCalls, 0);

  const accepted = transport(async () => fakeResponse(202, "", { text: async () => { textCalls += 1; return "ignored"; } }));
  await accepted.emit(makeEvent());
  assert.equal(textCalls, 0);
});

test("HttpTransport releases unused success bodies even if cleanup fails", async () => {
  let cancelled = 0;
  const http = transport(async () => new Response(new ReadableStream({
    cancel() {
      cancelled++;
      throw new Error("stream already closed");
    },
  }), { status: 202 }));
  await http.emit(makeEvent());
  assert.equal(cancelled, 1);
});

test("HttpTransport wraps HTTP and network failures with useful details", async () => {
  const httpFailure = transport(async () => fakeResponse(503, "service unavailable", { statusText: "Unavailable" }), { maxRetries: 0 });
  await assert.rejects(httpFailure.emit(makeEvent()), (error) => {
    assert.ok(error instanceof OpenLineageHttpError);
    assert.equal(error.status, 503);
    assert.equal(error.responseBody, "service unavailable");
    assert.match(error.message, /503 Unavailable/);
    return true;
  });

  const fetchCause = new Error("connection reset");
  const networkFailure = transport(async () => { throw fetchCause; });
  await assert.rejects(networkFailure.emit(makeEvent()), (error) => {
    assert.ok(error instanceof OpenLineageTransportError);
    assert.equal(error.cause, fetchCause);
    return true;
  });

  const noErrorBody = transport(async () => fakeResponse(500, "", {
    text: async () => { throw new Error("body unavailable"); },
  }), { maxRetries: 0 });
  await assert.rejects(noErrorBody.emit(makeEvent()), (error) => {
    assert.ok(error instanceof OpenLineageHttpError);
    assert.equal(error.responseBody, "");
    return true;
  });
});

test("retries transient HTTP responses and respects cancellation and server delays", async () => {
  const requests = [];
  const http = transport(async (_url, options) => {
    requests.push(options.body);
    return fakeResponse([429, 500, 204][requests.length - 1]);
  }, { retryDelayMs: 0 });
  await http.emit(makeEvent());
  assert.equal(requests.length, 3);
  assert.ok(requests.every((body) => body === requests[0]));

  let attempts = 0;
  const permanent = transport(async () => { attempts++; return fakeResponse(400); }, { retryDelayMs: 0 });
  await assert.rejects(permanent.emit(makeEvent()), { status: 400 });
  assert.equal(attempts, 1);

  const limited = transport(async () => ({
    ...fakeResponse(429), headers: new Headers({ "retry-after": "60" }),
  }), { retryDelayMs: 0 });
  await assert.rejects(limited.emit(makeEvent()), { status: 429 });

  const controller = new AbortController();
  const cancelled = transport(async () => {
    setTimeout(() => controller.abort(), 10);
    return fakeResponse(503);
  }, { retryDelayMs: 1000 });
  await assert.rejects(cancelled.emit(makeEvent(), { signal: controller.signal }), OpenLineageAbortError);
  for (const maxRetries of [-1, 1.5, 11]) {
    assert.throws(() => transport(async () => fakeResponse(200), { maxRetries }), RangeError);
  }
});

test("HttpTransport bounds concurrent requests and cancels queued requests", async () => {
  const pending = [];
  const http = transport(() => new Promise((resolve, reject) => pending.push({ resolve, reject })), {
    maxConcurrentRequests: 2,
    timeoutMs: 0,
  });
  const first = http.emit(makeEvent());
  const second = http.emit(makeEvent());
  const controller = new AbortController();
  const cancelled = assert.rejects(http.emit(makeEvent(), { signal: controller.signal }), OpenLineageAbortError);
  const last = http.emit(makeEvent());
  const turn = () => new Promise((resolve) => setImmediate(resolve));
  await turn();
  assert.equal(pending.length, 2);
  controller.abort();
  await cancelled;
  const failed = assert.rejects(first, OpenLineageTransportError);
  pending[0].reject(new Error("connection failed"));
  await failed;
  await turn();
  assert.equal(pending.length, 3);
  pending[1].resolve(fakeResponse(204));
  pending[2].resolve(fakeResponse(204));
  await Promise.all([second, last]);
  for (const maxConcurrentRequests of [0, -1, 1.5, Infinity]) {
    assert.throws(() => transport(async () => fakeResponse(200), { maxConcurrentRequests }), RangeError);
  }
});

test("queued requests keep their original event and batch bytes across retries", async () => {
  const gate = deferred();
  const bodies = [];
  const http = transport(async (_url, { body }) => {
    bodies.push(body);
    if (bodies.length === 1) return gate.promise;
    return fakeResponse(bodies.length === 2 || bodies.length === 4 ? 503 : 204);
  }, { maxConcurrentRequests: 1, timeoutMs: 0, retryDelayMs: 0 });
  const busy = http.emit(makeEvent());
  const event = makeEvent({ inputs: [{ namespace: "warehouse", name: "orders" }] });
  const original = JSON.stringify(event);
  let serializations = 0;
  event.toJSON = () => { serializations++; return { ...event, toJSON: undefined }; };
  const start = http.emit(event);
  const batch = [event, makeEvent({ eventType: "RUNNING" })];
  const expectedBatch = JSON.stringify([JSON.parse(original), batch[1]]);
  const pending = http.emitBatch(batch);
  event.eventType = "COMPLETE";
  event.inputs[0].name = "returns";
  batch.length = 0;
  const complete = http.emit(event);
  assert.equal(bodies.length, 1);
  gate.resolve(fakeResponse(204));
  await Promise.all([busy, start, pending, complete]);
  assert.deepEqual(bodies.slice(1, 5), [original, original, expectedBatch, expectedBatch]);
  assert.equal(serializations, 3);
  assert.deepEqual(JSON.parse(bodies[5]), makeEvent({
    eventType: "COMPLETE",
    inputs: [{ namespace: "warehouse", name: "returns" }],
  }));
});

test("invalid queued payloads reject before a slot opens and leave the queue usable", async () => {
  const gate = deferred();
  let calls = 0;
  const http = transport(async () => ++calls === 1 ? gate.promise : fakeResponse(204),
    { maxConcurrentRequests: 1, timeoutMs: 0 });
  const busy = http.emit(makeEvent());
  const bad = { ...makeEvent(), toJSON: () => ({}) };
  const invalid = assert.rejects(http.emit(bad), { name: "OpenLineageValidationError" });
  const invalidBatch = assert.rejects(http.emitBatch([makeEvent(), bad]), { name: "OpenLineageValidationError" });
  const valid = http.emit(makeEvent());
  try {
    const turn = new Promise((resolve) => setImmediate(() => resolve("still waiting")));
    assert.deepEqual(await Promise.race([Promise.all([invalid, invalidBatch]), turn]), [undefined, undefined]);
    assert.equal(calls, 1);
  } finally {
    gate.resolve(fakeResponse(204));
    await Promise.all([busy, valid]);
  }
  assert.equal(calls, 2);
});

test("cancellation before or during serialization prevents delivery", async () => {
  const http = transport(async () => assert.fail("fetch should not run"));
  for (const phase of ["before", "during", "invalid"]) {
    const controller = new AbortController();
    if (phase === "before") controller.abort("stop");
    let serialized = false;
    const event = { toJSON() {
      serialized = true;
      controller.abort("stop");
      return phase === "invalid" ? {} : makeEvent();
    } };
    await assert.rejects(http.emit(event, { signal: controller.signal }), OpenLineageAbortError);
    assert.equal(serialized, phase !== "before");
  }
});

test("HttpTransport reports JSON serialization failures and undefined payloads", async () => {
  const http = transport(async () => assert.fail("fetch should not run"));
  const circular = {};
  circular.self = circular;
  await assert.rejects(http.emit(circular), (error) => {
    assert.ok(error instanceof OpenLineageTransportError);
    assert.match(error.message, /Unable to serialize/);
    assert.ok(error.cause instanceof TypeError);
    return true;
  });
  await assert.rejects(http.emit(undefined), /could not be serialized/);
});

test("HttpTransport batches support silent and detailed responses", async () => {
  const silent = transport(async () => fakeResponse(204));
  assert.equal(await silent.emitBatch([makeEvent()]), undefined);
  assert.equal(await silent.emitBatch([]), undefined);

  let received;
  const response = {
    status: "partial_success",
    summary: { received: 2, successful: 1, failed: 1, retriable: 1, non_retriable: 0 },
    failed_events: [{ index: 1, reason: "temporarily unavailable", retriable: true }],
  };
  const detailed = transport(async (url, options) => {
    received = [url, options];
    return fakeResponse(200, JSON.stringify(response));
  });
  assert.deepEqual(await detailed.emitBatch([makeEvent(), makeEvent({ eventType: "COMPLETE" })]), response);
  assert.equal(received[0], "https://lineage.example/api/v1/lineage/batch");
  assert.equal(JSON.parse(received[1].body).length, 2);

  const minimal = transport(async () => fakeResponse(200, JSON.stringify(batchSuccess)));
  assert.deepEqual(await minimal.emitBatch([makeEvent()]), batchSuccess);

  const optionalFailureFields = {
    status: "partial_success",
    summary: { received: 1, successful: 0, failed: 1 },
    failed_events: [{ reason: "failure details without an index" }],
  };
  const optionalFields = transport(async () => fakeResponse(200, JSON.stringify(optionalFailureFields)));
  assert.deepEqual(await optionalFields.emitBatch([makeEvent()]), optionalFailureFields);
});

test("HttpTransport rejects acknowledgements that do not match the submitted batch", async () => {
  const events = [makeEvent(), makeEvent({ eventType: "COMPLETE" })];
  const summary = { received: 2, successful: 0, failed: 2 };
  const partial = { status: "partial_success", summary };
  const invalid = [
    batchSuccess,
    { status: "success", summary: { received: 3, successful: 3, failed: 0 } },
    { ...partial, failed_events: [{ index: 2 }] },
    { ...partial, failed_events: [{ index: 0 }, { index: 0 }] },
    { ...partial, failed_events: [{}, {}, {}] },
    { ...partial, summary: { ...summary, retriable: 3 } },
    { ...partial, summary: { ...summary, non_retriable: 3 } },
    { ...partial, summary: { ...summary, retriable: 1, non_retriable: 0 } },
    { ...partial, summary: { ...summary, retriable: 2 }, failed_events: [{ retriable: false }] },
    { ...partial, summary: { ...summary, non_retriable: 2 }, failed_events: [{ retriable: true }] },
  ];
  for (const response of invalid) {
    const http = transport(async () => Response.json(response));
    await assert.rejects(http.emitBatch(events), {
      name: "OpenLineageTransportError",
      message: /invalid response/,
    }, JSON.stringify(response));
  }
});

test("HttpTransport accepts partial failure details and checks the original batch size", async () => {
  const events = [makeEvent(), makeEvent({ eventType: "COMPLETE" })];
  const response = {
    status: "partial_success",
    summary: { received: 2, successful: 0, failed: 2, retriable: 1 },
    failed_events: [{ index: 1, retriable: false }],
  };
  const http = transport(async () => {
    events.length = 0;
    return Response.json(response);
  });
  assert.deepEqual(await http.emitBatch(events), response);
});

test("HttpTransport refuses to send a batch that lost events during serialization", async () => {
  const events = [makeEvent(), makeEvent({ eventType: "COMPLETE" })];
  events.toJSON = () => [events[0]];
  const http = transport(async () => assert.fail("fetch should not run"));
  await assert.rejects(http.emitBatch(events), /Invalid OpenLineage batch/);
});

test("HttpTransport reports empty, malformed, and unreadable batch responses", async () => {
  const empty = transport(async () => fakeResponse(200, ""));
  await assert.rejects(empty.emitBatch([makeEvent()]), /empty response body/);

  const invalidJson = transport(async () => fakeResponse(200, "{"));
  await assert.rejects(invalidJson.emitBatch([makeEvent()]), (error) => {
    assert.ok(error instanceof OpenLineageTransportError);
    assert.match(error.message, /invalid JSON/);
    assert.ok(error.cause instanceof SyntaxError);
    return true;
  });

  const readerFailure = new Error("stream read failed");
  const unreadable = transport(async () => fakeResponse(200, "", {
    text: async () => { throw readerFailure; },
  }));
  await assert.rejects(unreadable.emitBatch([makeEvent()]), (error) => {
    assert.ok(error instanceof OpenLineageTransportError);
    assert.match(error.message, /Unable to read/);
    assert.equal(error.cause, readerFailure);
    return true;
  });
});

test("HttpTransport rejects invalid batch response shapes", async (context) => {
  const validSummary = { received: 1, successful: 1, failed: 0 };
  const partial = { status: "partial_success", summary: { received: 1, successful: 0, failed: 1 } };
  const invalidResponses = [
    { ...batchSuccess, status: "failed" },
    { ...batchSuccess, summary: undefined },
    { ...batchSuccess, summary: null },
    { ...batchSuccess, summary: { ...validSummary, received: -1 } },
    { ...batchSuccess, summary: { received: 2, successful: 1, failed: 1 } },
    { ...batchSuccess, summary: { received: 1, successful: 0, failed: 1 } },
    { ...batchSuccess, status: "partial_success", summary: validSummary },
    { ...batchSuccess, summary: { ...validSummary, successful: 1.5 } },
    { ...batchSuccess, summary: { ...validSummary, failed: "0" } },
    { ...batchSuccess, summary: { ...validSummary, retriable: -1 } },
    { ...batchSuccess, summary: { ...validSummary, non_retriable: 1.5 } },
    { ...batchSuccess, failed_events: {} },
    { ...batchSuccess, failed_events: [{ index: 0 }] },
    { ...partial, failed_events: [null] },
    { ...partial, failed_events: [[]] },
    { ...partial, failed_events: [{ index: -1 }] },
    { ...partial, failed_events: [{ index: 0.5 }] },
    { ...partial, failed_events: [{ reason: 3 }] },
    { ...partial, failed_events: [{ retriable: "yes" }] },
  ];
  for (const [index, response] of invalidResponses.entries()) {
    await context.test(`invalid batch response ${index + 1}`, async () => {
      const http = transport(async () => fakeResponse(200, JSON.stringify(response)));
      await assert.rejects(http.emitBatch([makeEvent()]), /invalid response/);
    });
  }
});

test("HttpTransport converts pre-aborted and in-flight signals to abort errors", async () => {
  let fetchCalls = 0;
  const http = transport(async (_url, { signal }) => {
    fetchCalls += 1;
    return new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  }, { timeoutMs: 0 });

  const preAborted = new AbortController();
  preAborted.abort("cancel before fetch");
  await assert.rejects(http.emit(makeEvent(), { signal: preAborted.signal }), (error) => {
    assert.ok(error instanceof OpenLineageAbortError);
    assert.equal(error.message, "cancel before fetch");
    return true;
  });
  assert.equal(fetchCalls, 0);

  const controller = new AbortController();
  const pending = http.emit(makeEvent(), { signal: controller.signal });
  controller.abort("cancel during fetch");
  await assert.rejects(pending, (error) => {
    assert.ok(error instanceof OpenLineageAbortError);
    assert.equal(error.message, "cancel during fetch");
    return true;
  });
  assert.equal(fetchCalls, 1);
});

test("HttpTransport preserves an abort reason when fetch rejects with a different error", async () => {
  const controller = new AbortController();
  const reason = new OpenLineageAbortError("preserved caller reason");
  const http = transport(async (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("fetch cancellation")), { once: true });
  }), { timeoutMs: 0 });
  const pending = http.emit(makeEvent(), { signal: controller.signal });
  controller.abort(reason);
  await assert.rejects(pending, (error) => error === reason);
});

test("HttpTransport reports request timeouts and disabled timeouts remain pending until cancelled", async () => {
  const timed = transport(async (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  }), { timeoutMs: 2 });
  await assert.rejects(timed.emit(makeEvent()), (error) => {
    assert.ok(error instanceof OpenLineageTimeoutError);
    assert.equal(error.timeoutMs, 2);
    return true;
  });

  const http = transport(async (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  }), { timeoutMs: 0 });
  const controller = new AbortController();
  const pending = http.emit(makeEvent(), { signal: controller.signal });
  controller.abort("manual cancellation");
  await assert.rejects(pending, OpenLineageAbortError);
});

test("HttpTransport handles cancellation while reading a batch body", async () => {
  const controller = new AbortController();
  const http = transport(async (_url, { signal }) => fakeResponse(200, "", {
    text: () => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    }),
  }), { timeoutMs: 0 });
  const pending = http.emitBatch([makeEvent()], { signal: controller.signal });
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort("cancel during response read");
  await assert.rejects(pending, (error) => {
    assert.ok(error instanceof OpenLineageAbortError);
    assert.equal(error.message, "cancel during response read");
    return true;
  });
});

test("HttpTransport returns transport errors when successful response reads fail", async () => {
  const readFailure = new Error("cannot read response");
  const http = transport(async () => fakeResponse(200, "", {
    text: async () => { throw readFailure; },
  }));
  await assert.rejects(http.emitBatch([makeEvent()]), (error) => {
    assert.ok(error instanceof OpenLineageTransportError);
    assert.equal(error.cause, readFailure);
    return true;
  });
});

test("bounds error response bodies and cancels the remaining stream", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("x".repeat(50_000)));
    },
    cancel() { cancelled = true; },
  });
  const http = transport(async () => new Response(body, { status: 400 }));
  await assert.rejects(http.emit(makeEvent()), (error) => {
    assert.ok(error instanceof OpenLineageHttpError);
    assert.ok(error.responseBody.length < 17_000);
    assert.match(error.responseBody, /truncated/);
    return true;
  });
  assert.equal(cancelled, true);
});

test("canceling a stalled response releases the request slot for the next batch", async () => {
  for (const status of [200, 400]) {
    const reading = Promise.withResolvers();
    const body = new ReadableStream({
      pull() { reading.resolve(); },
      cancel() { return new Promise(() => {}); },
    }, { highWaterMark: 0 });
    let calls = 0;
    const http = transport(async () => ++calls === 1 ? new Response(body, { status }) : Response.json(batchSuccess),
      { maxConcurrentRequests: 1, timeoutMs: 0 });
    const controller = new AbortController();
    const first = http.emitBatch([makeEvent()], { signal: controller.signal });
    await reading.promise;
    const second = http.emitBatch([makeEvent()]);
    controller.abort("stop reading");
    await assert.rejects(first, OpenLineageAbortError);
    assert.equal(body.locked, false);
    assert.deepEqual(await second, batchSuccess);
  }
});

test("in-process handlers can consume the entire batch again on retry", async () => {
  const requests = [];
  const event = makeEvent();
  const http = new HttpTransport({
    url: "https://lineage.example/prefix",
    retryDelayMs: 0,
    requestHandler: async (request) => {
      assert.ok(request instanceof Request);
      assert.equal(request.url, "https://lineage.example/prefix/api/v1/lineage/batch");
      assert.deepEqual(await request.json(), [event]);
      requests.push(request);
      return requests.length === 1 ? new Response(null, { status: 503 }) : Response.json(batchSuccess);
    },
  });
  assert.deepEqual(await http.emitBatch([event]), batchSuccess);
  assert.equal(requests.length, 2);
  assert.notEqual(requests[0], requests[1]);
  const url = "https://lineage.example";
  assert.throws(() => new HttpTransport({ url, requestHandler: false }), /requestHandler/);
  assert.throws(() => new HttpTransport({ url, requestHandler: () => new Response(), fetch }), /either/);
});

test("an in-process handler observes caller cancellation through the Request", async () => {
  const controller = new AbortController();
  const http = new HttpTransport({
    url: "https://lineage.example",
    requestHandler: (request) => {
      controller.abort("stop");
      assert.equal(request.signal.aborted, true);
      return new Response(null, { status: 201 });
    },
  });
  await assert.rejects(http.emit(makeEvent(), { signal: controller.signal }), OpenLineageAbortError);
});
