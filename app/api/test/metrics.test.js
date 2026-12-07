const assert = require("node:assert/strict");
const { once } = require("node:events");
const { test } = require("node:test");
const app = require("../index");
const transactions = require("../TransactionService");

test("exports bounded routes, status counts and latency without counting probes", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.mock.method(transactions, "findTransactionById", async () => []);

  const first = await fetch(`${base}/metrics`);
  assert.equal(first.status, 200);
  assert.match(first.headers.get("content-type"), /text\/plain/);
  assert.match(await first.text(), /ledger_process_cpu_user_seconds_total/);

  for (const id of [123456, 987654]) {
    const response = await fetch(`${base}/api/transaction/${id}?test=unique`);
    assert.equal(response.status, 404);
    await response.text();
  }
  const invalid = await fetch(`${base}/api/transaction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid",
  });
  assert.equal(invalid.status, 400);
  await invalid.text();

  t.mock.method(transactions, "getAllTransactions", async () => {
    throw Object.assign(new Error("Offline"), { code: "ECONNREFUSED" });
  });
  await (await fetch(`${base}/api/transaction`)).text();
  await (await fetch(`${base}/api/livez`)).text();

  const output = await (await fetch(`${base}/metrics`)).text();
  assert.match(output, /ledger_http_requests_total\{method="GET",route="\/api\/transaction\/:id",status_code="404"\} 2/);
  assert.match(output, /ledger_http_requests_total\{method="POST",route="unmatched",status_code="400"\} 1/);
  assert.match(output, /ledger_http_requests_total\{method="GET",route="\/api\/transaction",status_code="503"\} 1/);
  assert.match(output, /ledger_http_request_duration_seconds_count\{method="GET",route="\/api\/transaction\/:id",status_code="404"\} 2/);
  assert.doesNotMatch(output, /123456|987654|test=unique|route="\/metrics"|route="\/api\/livez"/);
});
