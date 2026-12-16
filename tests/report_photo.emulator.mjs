import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(new URL("../functions/package.json", import.meta.url));
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const sharp = require("sharp");

const projectId = "demo-steady";
const bucketName = "demo-steady.appspot.com";
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (authHost !== "127.0.0.1:9099" || process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080" ||
  !["127.0.0.1:9199", "http://127.0.0.1:9199"].includes(process.env.FIREBASE_STORAGE_EMULATOR_HOST)) {
  throw new Error("Run with the local Auth, Firestore, Storage, Functions and Hosting emulators.");
}
const app = initializeApp({ projectId, storageBucket: bucketName });
const db = getFirestore(app);
const bucket = getStorage(app).bucket();
const week = "2026-12-07";
const estimateId = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const photoId = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const selection = { week, estimateId, meal: "lunch", index: 0 };
async function signUp(label) {
  const r = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-steady-key", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: label + "-" + crypto.randomUUID() + "@example.test", password: "fixture-only-pass", returnSecureToken: true }),
  });
  assert.equal(r.status, 200);
  return r.json();
}
async function photo(data, token) {
  const headers = { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) };
  const response = await fetch("http://127.0.0.1:5000/api/calorie-reviews/photo", {
    method: "POST", headers, body: JSON.stringify({ data }),
  });
  if (response.ok) assert.match(response.headers.get("Cache-Control") ?? "", /no-store/);
  return [response.status, await response.json()];
}

const owner = await signUp("meal-photo-owner");
const other = await signUp("meal-photo-other");
const doc = db.doc(`calorieReviews/${owner.localId}/reportPhotos/${week}`);
const object = bucket.file(`mealDrafts/${owner.localId}/${week}/${photoId}`);
const original = await sharp({ create: { width: 32, height: 24, channels: 3, background: "#357" } }).jpeg().toBuffer();
try {
  await doc.set({ estimateId, originalIds: { lunch: [photoId] } });
  await object.save(original, { contentType: "image/jpeg", resumable: false });
  assert.deepEqual(await photo(selection, owner.idToken), [200, { result: { image: original.toString("base64"), type: "image/jpeg" } }]);
  assert.equal((await photo(selection))[0], 401);
  assert.equal((await photo(selection, other.idToken))[0], 404);
  assert.equal((await photo({ ...selection, uid: owner.localId }, other.idToken))[0], 400);
  await object.delete();
  assert.equal((await photo(selection, owner.idToken))[0], 404);
  console.log("Hosting rewrite, authenticated original, signed-out denial, another-user denial and missing file passed.");
} finally {
  await Promise.allSettled([doc.delete(), object.delete()]);
}
