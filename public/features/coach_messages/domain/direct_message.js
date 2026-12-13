export const titleLimit = 120;
export const bodyLimit = 3000;
export const photoLimit = 3;
export const photoBytes = 3 * 1024 * 1024;
export const allowedPhotoTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
export const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const uidPattern = /^[a-zA-Z0-9_-]{1,128}$/;

export function directMessageDraft({ title, body, audience, selected, photos }) {
  const cleanTitle = typeof title === "string" ? title.trim() : "";
  const cleanBody = typeof body === "string" ? body.trim() : "";
  if (!cleanTitle || cleanTitle.length > titleLimit || !cleanBody || cleanBody.length > bodyLimit) {
    throw new Error("Enter a title and a message within the character limits.");
  }
  if (!Array.isArray(photos) || photos.length > photoLimit ||
      photos.some(file => !allowedPhotoTypes.has(file?.type) || file.size < 16 || file.size > photoBytes)) {
    throw new Error("Choose up to three JPG, PNG or WebP photos, each no larger than 3 MB.");
  }
  if (!Array.isArray(selected) || selected.length > 500 ||
      selected.some(uid => typeof uid !== "string" || !uidPattern.test(uid)) ||
      !["all", "selected"].includes(audience) || audience === "selected" && !selected.length) {
    throw new Error("Choose at least one linked student, or select all linked students.");
  }
  return { title: cleanTitle, body: cleanBody, audience, selected: audience === "all" ? [] : [...new Set(selected)], photos };
}
