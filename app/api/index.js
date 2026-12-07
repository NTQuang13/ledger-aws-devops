const express = require("express");
const cors = require("cors");
const fs = require("node:fs");
const path = require("node:path");

const envFile = path.join(__dirname, ".env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const transactions = require("./TransactionService");
const { observeRequest, metrics } = require("./metrics");

const app = express();
const api = express.Router();
const port = Number(process.env.PORT || 4000);

app.use(observeRequest);
app.get("/metrics", metrics);
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cors());

const asyncRoute = (handler) => (req, res, next) =>
  handler(req, res).catch(next);

function parseId(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const id = Number(value);
  if (
    !/^[1-9]\d*$/.test(String(value)) ||
    !Number.isInteger(id) ||
    id > 4294967295
  ) {
    return null;
  }
  return id;
}

function validTransaction({ amount, desc }) {
  return (
    (typeof amount === "string" || typeof amount === "number") &&
    /^-?\d{1,10}(\.\d{1,2})?$/.test(String(amount)) &&
    typeof desc === "string" && desc.trim().length > 0 && desc.length <= 255
  );
}

api.get("/health", (req, res) => {
  res.json("This is the health check");
});

api.get("/livez", (req, res) => {
  res.json({ status: "alive" });
});

api.get("/readyz", async (req, res) => {
  try {
    await transactions.checkReadiness();
    res.json({ status: "ready" });
  } catch (err) {
    console.error(`GET /readyz: ${err.code || err.name}`);
    res.status(503).json({ status: "not ready" });
  }
});

api.post(
  "/transaction",
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    if (!validTransaction(body)) {
      return res.status(400).json({ message: "Invalid amount or description" });
    }

    const { amount, desc } = body;
    const result = await transactions.addTransaction(String(amount), desc);
    res.status(201).json({
      id: result.insertId,
      message: "Transaction created",
    });
  }),
);

api.get(
  "/transaction",
  asyncRoute(async (req, res) => {
    res.json({ result: await transactions.getAllTransactions() });
  }),
);

api.delete("/transaction", (req, res) => {
  res.set("Allow", "GET, HEAD, POST");
  res.status(405).json({ message: "Bulk deletion is disabled" });
});

const readTransaction = asyncRoute(async (req, res) => {
  const id = parseId(req.params.id ?? req.query.id ?? req.body?.id);
  if (id === null) return res.status(400).json({ message: "Invalid id" });

  const [row] = await transactions.findTransactionById(id);
  if (!row) return res.status(404).json({ message: "Transaction not found" });

  res.json({ id: row.id, amount: row.amount, desc: row.description });
});

const deleteTransaction = asyncRoute(async (req, res) => {
  const id = parseId(req.params.id ?? req.body?.id);
  if (id === null) return res.status(400).json({ message: "Invalid id" });

  const result = await transactions.deleteTransactionById(id);
  if (result.affectedRows === 0) {
    return res.status(404).json({ message: "Transaction not found" });
  }

  res.json({ message: "Transaction deleted", id });
});

api.route("/transaction/id").get(readTransaction).delete(deleteTransaction);

api.route("/transaction/:id")
  .get(readTransaction)
  .put(asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) return res.status(400).json({ message: "Invalid id" });

    const body = req.body || {};
    if (!validTransaction(body)) {
      return res.status(400).json({ message: "Invalid amount or description" });
    }

    const { amount, desc } = body;
    const result = await transactions.updateTransaction(id, String(amount), desc);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Transaction not found" });
    }

    res.json({ message: "Transaction updated", id });
  }))
  .delete(deleteTransaction);

app.use("/api", api);
app.use("/api", (req, res) => {
  res.status(404).json({ message: "API endpoint not found" });
});
app.use(api);

// Serve the production frontend directly from Node after `npm run build`.
const buildDirectory = path.join(__dirname, "../web-tier/build");
if (fs.existsSync(path.join(buildDirectory, "index.html"))) {
  app.use(express.static(buildDirectory));
  app.get("*", (req, res) => {
    res.sendFile(path.join(buildDirectory, "index.html"));
  });
}

const connectionErrors = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "PROTOCOL_CONNECTION_LOST",
]);

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Invalid JSON" });
  }

  console.error(`${req.method} ${req.path}: ${err.code || err.name}`);

  if (connectionErrors.has(err.code)) {
    return res.status(503).json({ message: "Database unavailable" });
  }

  res.status(500).json({ message: "Internal server error" });
});

if (require.main === module) {
  app.listen(port, process.env.HOST || "127.0.0.1", () => {
    console.log(`Backend listening on port ${port}`);
  });
}

module.exports = app;
