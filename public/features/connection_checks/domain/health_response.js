export function validateHealthResponse(response) {
  if (response?.ok !== true || response.service !== "steady"
    || typeof response.serverTime !== "string" || !Number.isFinite(Date.parse(response.serverTime))) {
    throw new Error("The backend returned an unexpected health response.");
  }
}
