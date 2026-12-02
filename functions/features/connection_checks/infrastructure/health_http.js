function handleHealthRequest(request, response) {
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
}

module.exports = { handleHealthRequest };
