export const mealPhotoTimeout = "steady/meal-photo-timeout";

// Only these fixed codes are shown. SDK errors can contain private object paths.
export function mealPhotoErrorCode(error, phase) {
  if (phase === "decode") return "photo-decode";
  switch (error?.code) {
    case "steady/meal-photo-decode": return "photo-decode";
    case "storage/object-not-found": return "photo-not-found";
    case "storage/unauthenticated": return "photo-sign-in";
    case "storage/unauthorized": return "photo-access-denied";
    case "storage/retry-limit-exceeded":
    case mealPhotoTimeout: return "photo-timeout";
    default: return "photo-download";
  }
}
