import { validateHealthResponse } from "./domain/health_response.js";
import { requestHealth } from "./infrastructure/health_gateway.js";

export { initializeFirebaseApp } from "../../utils/firebase/firebase_app.js";

export async function checkBackendHealth() {
  const response = await requestHealth();
  validateHealthResponse(response);
  return response;
}
