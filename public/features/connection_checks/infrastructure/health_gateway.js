import { fetchJson } from "../../../utils/fetch_json.js";

export function requestHealth() {
  return fetchJson("/api/health", "Backend health check");
}
