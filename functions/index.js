const { onRequest } = require("firebase-functions/v2/https");

exports.healthCheck = onRequest({
  region: "us-central1",
  maxInstances: 2,
  timeoutSeconds: 10,
  memory: "128MiB",
  invoker: "public",
}, (request, response) => {
  response.set("Cache-Control", "no-store");
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.set("Allow", "GET, HEAD");
    response.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }
  response.status(200).json({
    ok: true,
    service: "steady",
    serverTime: new Date().toISOString(),
  });
});
