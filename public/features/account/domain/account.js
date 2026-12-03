const usernamePattern = /^[a-z0-9][a-z0-9_-]{2,23}$/;
const pinPattern = /^\d{6}$/;
const commonPins = new Set(["123456", "654321", "121212", "112233", "123123"]);
const reservedUsername = "tltong2";
export const accountDomain = "accounts.steady-da7ef.web.app";

export function normalizeUsername(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function validateCredentials(username, pin, signingUp) {
  if (!usernamePattern.test(username) || !pinPattern.test(pin)) {
    throw Object.assign(new Error("Enter a valid username and a six-digit PIN."), { status: 400 });
  }
  if (signingUp && username === reservedUsername) {
    throw Object.assign(new Error("That username is taken. Choose another."), { status: 409 });
  }
  if (signingUp && commonPins.has(pin)) {
    throw Object.assign(new Error("Choose a less predictable six-digit PIN."), { status: 400 });
  }
}

export function normalizeName(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, 40) : "";
}

export function accountEmail(username) {
  return `${username}@${accountDomain}`;
}
