import { currentUser } from "../../../utils/firebase/auth.js";

const photoTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const photoError = code => Object.assign(new Error("Couldn’t load the saved full photo."), { code });
const failureCodes = Object.freeze({
  NOT_FOUND: "storage/object-not-found",
  UNAUTHENTICATED: "storage/unauthenticated",
  PERMISSION_DENIED: "storage/unauthorized",
  DEADLINE_EXCEEDED: "storage/retry-limit-exceeded",
  DATA_LOSS: "steady/meal-photo-decode",
});

export async function readFullReportPhoto(selection, signal) {
  const user = await currentUser();
  if (!user) throw photoError("storage/unauthenticated");
  const token = await user.getIdToken();
  const response = await fetch("/api/calorie-reviews/photo", {
    method: "POST", cache: "no-store", signal,
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ data: selection }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.error) {
    const status = payload?.error?.status;
    const code = Object.hasOwn(failureCodes, status) ? failureCodes[status] : "steady/report-photo-download";
    throw photoError(code);
  }
  const photo = payload?.result;
  if (!photoTypes.has(photo?.type) || typeof photo.image !== "string" ||
      !photo.image.length || photo.image.length > 800_000) {
    throw photoError("steady/meal-photo-decode");
  }
  try {
    return new Blob([Uint8Array.from(atob(photo.image), char => char.charCodeAt(0))], { type: photo.type });
  } catch {
    throw photoError("steady/meal-photo-decode");
  }
}
