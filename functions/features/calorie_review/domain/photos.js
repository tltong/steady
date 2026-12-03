const meals = ["breakfast", "lunch", "dinner", "snacks"];
const validId = /^[a-f0-9-]{36}$/;

function validDraft(draft) {
  if (!draft || typeof draft.note !== "string" || draft.note.length > 900) return false;
  const groups = meals.map(meal => draft.meals?.[meal]);
  return groups.every(group => group && Array.isArray(group.ids) && group.ids.length <= 3 &&
    group.ids.every(id => typeof id === "string" && validId.test(id)) &&
    new Set(group.ids).size === group.ids.length && typeof group.skipped === "boolean" &&
    group.skipped !== Boolean(group.ids.length) && typeof group.note === "string" && group.note.length <= 900) &&
    groups.some(group => group.ids.length);
}

function firstBytesMatch(bytes, type) {
  if (bytes.length < 16) return false;
  if (type === "image/jpeg") return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (type === "image/png") return [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
  return type === "image/webp" && bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP";
}

module.exports = { meals, validDraft, firstBytesMatch };
