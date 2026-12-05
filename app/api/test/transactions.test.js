const assert = require("node:assert/strict");
const { once } = require("node:events");
const { before, after, test } = require("node:test");
const app = require("../index");
const transactions = require("../TransactionService");

let server;
let baseUrl;

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

function send(path, method, body) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

for (const prefix of ["", "/api"]) {
  test(`creates, reads, updates, and deletes one transaction (${prefix || "/"})`, async (t) => {
    const row = { id: 7, amount: "12.50", description: "P1 test" };

    const add = t.mock.method(transactions, "addTransaction", async () => ({
      insertId: row.id,
    }));
    t.mock.method(transactions, "getAllTransactions", async () => [row]);
    const find = t.mock.method(transactions, "findTransactionById", async () => [row]);
    const update = t.mock.method(transactions, "updateTransaction", async () => ({
      affectedRows: 1,
    }));
    const remove = t.mock.method(
      transactions,
      "deleteTransactionById",
      async () => ({ affectedRows: 1 }),
    );

    const created = await send(`${prefix}/transaction`, "POST", {
      amount: row.amount,
      desc: row.description,
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).id, row.id);
    assert.deepEqual(add.mock.calls[0].arguments, [row.amount, row.description]);

    const listed = await fetch(`${baseUrl}${prefix}/transaction`);
    assert.equal(listed.status, 200);
    assert.deepEqual(await listed.json(), { result: [row] });

    const path = `${prefix}/transaction/${row.id}`;
    const found = await fetch(`${baseUrl}${path}`);
    assert.equal(found.status, 200);
    assert.deepEqual(await found.json(), { id: row.id, amount: row.amount, desc: row.description });
    assert.deepEqual(find.mock.calls[0].arguments, [row.id]);

    const changed = await send(path, "PUT", { amount: "8.00", desc: "Updated" });
    assert.equal(changed.status, 200);
    assert.equal((await changed.json()).id, row.id);
    assert.deepEqual(update.mock.calls[0].arguments, [row.id, "8.00", "Updated"]);

    const deleted = await send(path, "DELETE");
    assert.equal(deleted.status, 200);
    assert.equal((await deleted.json()).id, row.id);
    assert.deepEqual(remove.mock.calls[0].arguments, [row.id]);
  });
}

test("serves health checks and JSON errors under /api without a reverse proxy", async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);
  assert.equal(await health.json(), "This is the health check");

  const missing = await fetch(`${baseUrl}/api/missing`);
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { message: "API endpoint not found" });
});

test("validates updates and returns 404 for a missing transaction", async (t) => {
  const update = t.mock.method(transactions, "updateTransaction", async () => ({
    affectedRows: 0,
  }));
  const body = { amount: "8.00", desc: "Updated" };

  const invalidId = await send("/transaction/wrong", "PUT", body);
  assert.equal(invalidId.status, 400);
  await invalidId.json();

  const invalidAmount = await send("/transaction/7", "PUT", { ...body, amount: "invalid" });
  assert.equal(invalidAmount.status, 400);
  await invalidAmount.json();
  assert.equal(update.mock.callCount(), 0);

  const missing = await send("/transaction/7", "PUT", body);
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { message: "Transaction not found" });
});

test("returns 503 on database failure and stays alive", async (t) => {
  const unavailable = async () => {
    throw Object.assign(new Error("Connection refused"), {
      code: "ECONNREFUSED",
    });
  };

  t.mock.method(transactions, "addTransaction", unavailable);
  t.mock.method(transactions, "checkReadiness", unavailable);

  const created = await send("/transaction", "POST", {
    amount: "12.50",
    desc: "P1 test",
  });
  assert.equal(created.status, 503);
  assert.deepEqual(await created.json(), { message: "Database unavailable" });

  const ready = await fetch(`${baseUrl}/readyz`);
  assert.equal(ready.status, 503);
  assert.deepEqual(await ready.json(), { status: "not ready" });

  const live = await fetch(`${baseUrl}/livez`);
  assert.equal(live.status, 200);
  await live.json();
});
