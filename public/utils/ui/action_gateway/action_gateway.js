import { requestSteady } from "/utils/steady_request.js?v=custom-workouts-1";

export async function api(path, options) {
  const response = await requestSteady(path, options);
  if (response.status === 401) {
    location.replace("/");
    throw new Error("Sign in to continue.");
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || "Couldn’t complete that request. Please try again."), {
    status: response.status,
  });
  return body;
}

export function post(path, data) {
  return api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
}
