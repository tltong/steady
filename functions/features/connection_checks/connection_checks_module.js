const { onRequest } = require("firebase-functions/v2/https");
const { handleHealthRequest } = require("./infrastructure/health_http.js");

exports.healthCheck = onRequest({
  region: "us-central1",
  maxInstances: 2,
  timeoutSeconds: 10,
  memory: "128MiB",
  invoker: "public",
}, handleHealthRequest);
