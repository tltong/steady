import assert from "node:assert/strict";
import test from "node:test";

const host = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
assert.match(host ?? "", /^(127\.0\.0\.1|localhost):\d+$/);
assert.match(authHost ?? "", /^(127\.0\.0\.1|localhost):\d+$/);
const project = "demo-steady";
const docs = `http://${host}/v1/projects/${project}/databases/(default)/documents`;
const type = value => {
  if (value === null) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return { integerValue: String(value) };
  return { mapValue: { fields: fields(value) } };
};
const fields = value => Object.fromEntries(Object.entries(value).map(([k, v]) => [k, type(v)]));
async function account() {
  const response = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: `${crypto.randomUUID()}@testing.invalid`, password: crypto.randomUUID(), returnSecureToken: true }),
  });
  assert.equal(response.status, 200, await response.clone().text());
  return response.json();
}
async function document(path, token, { method = "GET", data, mask } = {}, expected = 200) {
  const response = await fetch(docs + "/" + path + (mask ? "?updateMask.fieldPaths=" + mask : ""), {
    method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: data ? JSON.stringify({ fields: fields(data) }) : undefined,
  });
  assert.equal(response.status, expected, method + " " + path + ": " + await response.clone().text());
  return response.json();
}
const patch = (path, token, data, mask, expected) => document(path, token, { method: "PATCH", data, mask }, expected);
const seed = (path, data) => patch(path, "owner", data);
test("coach can write only their own comments for assigned students' submitted current and past reports", async () => {
  const [student, coach, unrelated] = await Promise.all([account(), account(), account()]);
  const uid = student.localId;
  const base = `calorieReviews/${uid}`;
  const prior = "2026-11-23", current = "2026-12-07", noReport = "2026-11-30";
  const c = week => `${base}/coachComments/${week}`;
  await Promise.all([
    seed(`profiles/${uid}`, { trainer: false }),
    seed(`profiles/${coach.localId}`, { trainer: true }),
    seed(`profiles/${unrelated.localId}`, { trainer: true }),
    seed(`coachLinks/${uid}`, { trainerId: coach.localId }),
    ...[prior,current].map(week => seed(`${base}/weeks/${week}`, { estimate: { calories: 1800 } })),
  ]);
  const first = { coachId: coach.localId, text: "Good start." };
  await patch(c(noReport), coach.idToken, first, undefined, 403);
  await patch(c(prior), unrelated.idToken, { ...first, coachId: unrelated.localId }, undefined, 403);
  await patch(c(prior), student.idToken, first, undefined, 403);
  await patch(c(prior), coach.idToken, { ...first, text: "x".repeat(1001) }, undefined, 403);
  await patch(c(prior), coach.idToken, { ...first, estimate: { calories: 0 } }, undefined, 403);
  await patch(c(prior), coach.idToken, first);
  await patch(c(current), coach.idToken, { ...first, text: "Keep it up." });
  await patch(c(prior), coach.idToken, { ...first, text: "An updated note." });
  const read = await document(c(prior), student.idToken);
  assert.equal(read.fields.text.stringValue, "An updated note.");
  await document(c(prior), unrelated.idToken, {}, 403);
  await document(`${base}/weeks/${prior}`, coach.idToken, {}, 403);
  const original = await document(`${base}/weeks/${prior}`, student.idToken);
  assert.equal(original.fields.estimate.mapValue.fields.calories.integerValue, "1800");
  await seed(`coachLinks/${uid}`, { trainerId: unrelated.localId });
  await patch(c(prior), coach.idToken, first, undefined, 403);
  await patch(c(prior), unrelated.idToken, { coachId: unrelated.localId, text: "Not my comment." }, undefined, 403);
});
test("coach intro is limited to the owner and visible only with existing invite authorization", async () => {
  const [student, coach] = await Promise.all([account(), account()]);
  const uid = coach.localId, key = `coachProfiles/${uid}`;
  const code = "INTRO1";
  await Promise.all([
    seed(`profiles/${uid}`, { trainer: true }),
    seed(`profiles/${student.localId}`, { trainer: false }),
    seed(key, { name: "Test coach", inviteCode: code }),
    seed("coachInvites/" + code, { trainerId: uid, name: "Test coach" }),
  ]);
  await document(key, student.idToken, {}, 403);
  await patch(key, coach.idToken, { introduction: "a".repeat(501) }, "introduction", 403);
  const introduction = "Our focus is consistency.";
  await patch(key, coach.idToken, { introduction }, "introduction");
  await patch(`coachPreviews/${student.localId}/coaches/${uid}`, student.idToken, { code, expires: Date.now()+600000 });
  const preview = await document(key, student.idToken);
  assert.equal(preview.fields.introduction.stringValue, introduction);
  await patch(key, student.idToken, { introduction: "No." }, "introduction", 403);
});
