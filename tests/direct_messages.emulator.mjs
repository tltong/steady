import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(new URL("../functions/package.json", import.meta.url));
const sharp = require("sharp");
for (const key of ["FIRESTORE_EMULATOR_HOST", "FIREBASE_AUTH_EMULATOR_HOST", "FIREBASE_STORAGE_EMULATOR_HOST"]) {
  assert.match(process.env[key] ?? "", /^(127\.0\.0\.1|localhost):\d+$/);
}
const project = "demo-steady";
const { initializeApp } = require("firebase-admin/app");
initializeApp({ projectId: project, storageBucket: `${project}.appspot.com` });
const { deliverDirectMessage } = require("../functions/features/coach_messages/application/deliver_direct_message.js");
const docs = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${project}/databases/(default)/documents/`;
const objects = `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}/v0/b/${project}.appspot.com/o`;
const type = value => value === null ? { nullValue: null }
  : Array.isArray(value) ? { arrayValue: { values: value.map(type) } }
  : typeof value === "string" ? { stringValue: value }
  : typeof value === "boolean" ? { booleanValue: value }
  : typeof value === "number" ? { integerValue: String(value) } : { mapValue: { fields: fields(value) } };
const fields = value => Object.fromEntries(Object.entries(value).map(([key, val]) => [key, type(val)]));
const token = user => typeof user === "string" ? user : user.idToken;

async function account(trainer) {
  const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: `${crypto.randomUUID()}@testing.invalid`, password: crypto.randomUUID(), returnSecureToken: true }),
  });
  assert.equal(response.status, 200, await response.clone().text());
  const user = await response.json();
  await doc("profiles/" + user.localId, "owner", "PATCH", { trainer, username: "emulator", displayName: "Coach Example" });
  return user;
}

async function doc(path, user, method = "GET", data, expected = 200, mask = "") {
  const response = await fetch(docs + path + (mask ? "?updateMask.fieldPaths=" + mask : ""), {
    method, headers: { Authorization: "Bearer " + token(user), "Content-Type": "application/json" },
    body: data ? JSON.stringify({ fields: fields(data) }) : undefined,
  });
  assert.equal(response.status, expected, method + " " + path + ": " + await response.clone().text());
  return response.json();
}

async function photo(path, user, { bytes, expected = 200, read = true } = {}) {
  const endpoint = bytes ? objects + "?uploadType=media&name=" + encodeURIComponent(path)
    : objects + "/" + encodeURIComponent(path) + (read ? "?alt=media" : "");
  const boundary = "steady-emulator-upload";
  const body = bytes ? Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: path, contentType: "image/png" })}\r\n--${boundary}\r\nContent-Type: image/png\r\n\r\n`),
    bytes, Buffer.from(`\r\n--${boundary}--\r\n`),
  ]) : undefined;
  const response = await fetch(endpoint, {
    method: bytes ? "POST" : "GET", body,
    headers: { Authorization: "Firebase " + token(user), ...(bytes ?
      { "Content-Type": `multipart/related; boundary=${boundary}`, "X-Goog-Upload-Protocol": "multipart" } : {}) },
  });
  assert.equal(response.status, expected, await (response.status === expected ? Promise.resolve("") : response.clone().text()));
  return response;
}

const delivery = (owner, coach, id) => `coachInboxes/${owner.localId}/directMessages/${coach.localId}_${id}`;
const request = (coach, id) => `coachOutboxes/${coach.localId}/directMessages/${id}`;
const payload = (changes = {}) => ({
  title: "A training update", body: "Try a short walk after lunch.", photoCount: 0,
  audience: "all", selected: [], state: "queued", createdAt: Date.now(), ...changes,
});
async function waitForSend(coach, id, expected) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const { fields: f } = await doc(request(coach, id), coach);
    if (["sent", "failed"].includes(f.state.stringValue)) {
      assert.equal(f.state.stringValue, expected, JSON.stringify(f.error));
      return f;
    }
    await sleep(280);
  }
  assert.fail("Background delivery did not finish");
}

test("selected and all messages send privately, preserve unread state, and enforce attachment access", async () => {
  const [coach, otherCoach, a, b, unlinked] = await Promise.all([
    account(true), account(true), account(false), account(false), account(false),
  ]);
  await Promise.all([a, b].map(student => doc("coachLinks/" + student.localId, "owner", "PATCH", {
    id: crypto.randomUUID(), studentId: student.localId, trainerId: coach.localId, endedAt: null,
  })));
  const selected = crypto.randomUUID();
  const src = `coachMessageDrafts/${coach.localId}/${selected}/0`;
  const attachment = `coachMessageAssets/${coach.localId}/messages/${selected}/photos/0`;
  const png = await sharp({ create: { width: 24, height: 24, channels: 3, background: "salmon" } }).png().toBuffer();
  await photo(src, unlinked, { bytes: png, expected: 403 });
  const boundary = `coachMessageDrafts/${coach.localId}/${crypto.randomUUID()}/0`;
  const withPadding = size => Buffer.concat([png, Buffer.alloc(size - png.length)]);
  await photo(boundary, coach, { bytes: withPadding(1_000_000) });
  await photo(boundary, coach, { bytes: withPadding(1_000_001), expected: 403 });
  await Promise.all([0, 1, 2].map(slot => photo(src.replace(/0$/, String(slot)), coach, { bytes: png })));
  await photo(src.replace(/0$/, "3"), coach, { bytes: png, expected: 403 });
  await doc(request(a, selected), a, "PATCH", payload(), 403);
  const selectedRequest = payload({ audience: "selected", photoCount: 3, selected: [a.localId, unlinked.localId] });
  await doc(request(coach, selected), coach, "PATCH", selectedRequest);
  await photo(src, coach, { bytes: png, expected: 403 });
  await deliverDirectMessage(coach.localId, selected, selectedRequest);
  const sent = await waitForSend(coach, selected, "sent");
  assert.equal(sent.delivered.integerValue, "1");
  const received = await doc(delivery(a, coach, selected), a);
  assert.equal(received.fields.body.stringValue, "Try a short walk after lunch.");
  assert.equal(received.fields.readAt.nullValue, null);
  assert.equal(received.fields.selected, undefined);
  await doc(delivery(b, coach, selected), b, "GET", undefined, 404);
  await doc(delivery(a, coach, selected), b, "GET", undefined, 403);
  await doc(delivery(a, coach, selected), coach, "GET", undefined, 403);
  await doc(delivery(a, coach, selected), a, "PATCH", { body: "Other" }, 403, "body");
  await doc(delivery(a, coach, selected), a, "PATCH", { readAt: Date.now() }, 200, "readAt");
  await doc(delivery(a, coach, selected), a, "PATCH", { readAt: null }, 403, "readAt");
  await deliverDirectMessage(coach.localId, selected, selectedRequest);
  assert.ok((await doc(delivery(a, coach, selected), a)).fields.readAt.integerValue);
  for (const slot of [0, 1, 2]) {
    const point = attachment.replace(/0$/, String(slot));
    const { fields: asset } = await doc(point, a);
    assert.equal((await sharp(Buffer.from(asset.webp.stringValue, "base64")).metadata()).format, "webp");
  }
  await doc(attachment, b, "GET", undefined, 403);
  await doc(attachment, otherCoach, "GET", undefined, 403);
  await doc(attachment, a, "PATCH", { webp: "tampered" }, 403);

  const all = crypto.randomUUID();
  const allRequest = payload();
  await doc(request(coach, all), coach, "PATCH", allRequest);
  await deliverDirectMessage(coach.localId, all, allRequest);
  assert.equal((await waitForSend(coach, all, "sent")).delivered.integerValue, "2");
  await doc(delivery(b, coach, all), b);
  await doc(delivery(unlinked, coach, all), unlinked, "GET", undefined, 404);
  await doc(request(coach, all), coach, "PATCH", payload({ body: "Trying to overwrite a sent message." }), 403);

  const missing = crypto.randomUUID();
  const missingRequest = payload({ photoCount: 1 });
  await doc(request(coach, missing), coach, "PATCH", missingRequest);
  await deliverDirectMessage(coach.localId, missing, missingRequest);
  await waitForSend(coach, missing, "failed");
  await doc(delivery(a, coach, missing), a, "GET", undefined, 404);
});
