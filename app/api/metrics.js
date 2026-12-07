const client = require("prom-client");

const registry = new client.Registry();
client.collectDefaultMetrics({ register: registry, prefix: "ledger_" });

const labels = ["method", "route", "status_code"];
const requests = new client.Counter({
  name: "ledger_http_requests_total",
  help: "Completed application HTTP requests",
  labelNames: labels,
  registers: [registry],
});
const duration = new client.Histogram({
  name: "ledger_http_request_duration_seconds",
  help: "Application HTTP response duration in seconds",
  labelNames: labels,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry],
});

// Keep health checks and Prometheus scrapes out of application traffic metrics.
const excluded = new Set([
  "/metrics", "/health", "/livez", "/readyz",
  "/api/health", "/api/livez", "/api/readyz",
]);

function observeRequest(req, res, next) {
  if (excluded.has(req.path)) return next();
  const end = duration.startTimer();
  res.once("finish", () => {
    // Use route templates, never transaction IDs or query strings as labels.
    const prefix = req.originalUrl.startsWith("/api/") ? "/api" : "";
    const route = req.route ? `${prefix}${req.route.path}` : "unmatched";
    const values = { method: req.method, route, status_code: String(res.statusCode) };
    requests.inc(values);
    end(values);
  });
  next();
}

async function metrics(req, res, next) {
  try {
    res.set("Content-Type", registry.contentType);
    res.end(await registry.metrics());
  } catch (err) {
    next(err);
  }
}

module.exports = { observeRequest, metrics };
