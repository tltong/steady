const validUid = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const validId = value => typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const text = (value, max) => typeof value === "string" && value.trim().length > 0 && value.length <= max;

function validDirectMessage(request, id) {
  return validId(id) && request?.state === "queued" && text(request.title, 120) && text(request.body, 3000) &&
    Number.isInteger(request.photoCount) && request.photoCount >= 0 && request.photoCount <= 3 &&
    Array.isArray(request.selected) && request.selected.length <= 500 &&
    request.selected.every(validUid) &&
    (request.audience === "all" ? request.selected.length === 0 :
      request.audience === "selected" && request.selected.length > 0);
}

function recipientsFor(request, linked) {
  const current = new Set(linked.filter(validUid));
  return request.audience === "all" ? [...current] : [...new Set(request.selected)].filter(uid => current.has(uid));
}

module.exports = { validDirectMessage, validUid, validId, recipientsFor };
