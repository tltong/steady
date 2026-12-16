import assert from "node:assert/strict";
import test from "node:test";
import reader from "../functions/features/calorie_review/application/report_photo.js";
import { submittedReviewHistory } from "../public/features/calorie_review/domain/coach_comments.js";
import { progressReport } from "../public/features/programme/domain/progress.js";

const week = "2026-12-07";
const estimateId = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const photoId = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const data = { week, estimateId, meal: "lunch", index: 0 };
const bytes = Buffer.from([255, 216, 255, ...Array(20).fill(0)]);

function fixture({ id = photoId, photoError, file = { bytes, type: "image/jpeg" } } = {}) {
  const calls = [];
  const run = reader.reportPhotoReader({
    readReportPhotos: async (uid, week) => {
      calls.push(["report", uid, week]);
      return uid === "student-owner" ? { estimateId, originalIds: { lunch: [id] }} : undefined;
    },
    readPhoto: async (uid, week, id) => {
      calls.push(["photo", uid, week, id]);
      if (photoError) throw photoError;
      return file;
    },
  });
  return { calls, run };
}

test("only the signed-in owner's saved report can yield the exact photo", async () => {
  const { calls, run } = fixture();
  const result = await run({ auth: { uid: "student-owner" }, data });
  assert.deepEqual(result, { image: bytes.toString("base64"), type: "image/jpeg" });
  assert.deepEqual(calls, [["report", "student-owner", week], ["photo", "student-owner", week, photoId]]);
  calls.length = 0;
  await assert.rejects(run({ auth: { uid: "another-user" }, data }), { code: "not-found" });
  assert.deepEqual(calls, [["report", "another-user", week]]);
});

test("signed-out and malformed requests never read private records", async () => {
  const { calls, run } = fixture();
  await assert.rejects(run({ data }), { code: "unauthenticated" });
  for (const invalid of [{ ...data, uid: "student-owner" }, { ...data, index: 3 },
    { ...data, week: "../other" }, { ...data, meal: "__proto__" }, { ...data, estimateId: "not-an-id" }]) {
    await assert.rejects(run({ auth: { uid: "student-owner" }, data: invalid }), { code: "invalid-argument" });
  }
  assert.deepEqual(calls, []);
});

test("a stale report, missing slot, invalid stored ID or deleted object is unavailable", async () => {
  const auth = { uid: "student-owner" };
  const { calls, run } = fixture();
  await assert.rejects(run({ auth, data: { ...data, index: 1 } }), { code: "not-found" });
  await assert.rejects(run({ auth, data: { ...data, estimateId: photoId } }), { code: "not-found" });
  assert.equal(calls.filter(([op]) => op === "photo").length, 0);
  const bad = fixture({ id: "../../unowned" });
  await assert.rejects(bad.run({ auth, data }), { code: "not-found" });
  assert.equal(bad.calls.length, 1);
  const gone = fixture({ photoError: Object.assign(new Error("private object path"), { code: 404 }) });
  await assert.rejects(gone.run({ auth, data }), { code: "not-found", message: "The saved full photo is unavailable." });
});

test("oversized, invalid, and unavailable photo responses contain no bytes or private errors", async () => {
  const auth = { uid: "student-owner" };
  for (const file of [{ bytes: Buffer.from("bad"), type: "image/jpeg" }, { bytes: Buffer.alloc(600001), type: "image/jpeg" }]) {
    await assert.rejects(fixture({ file }).run({ auth, data }), { code: "data-loss" });
  }
  const blocked = fixture({ photoError: new Error("private file path") });
  await assert.rejects(blocked.run({ auth, data }), { code: "unavailable", message: "Couldn’t load the saved full photo." });
});

test("review history includes submitted reviews outside the current plan and timeline page", () => {
  const reports = Array.from({ length: 12 }, (_, i) => {
    const week = new Date(Date.UTC(2026, 7, 3 + i * 7)).toISOString().slice(0, 10);
    return { week, day: week, estimate: { calories: 1000 + i } };
  });
  const progress = progressReport("2026-12-14", "2026-12-16", {}, [], [], [], reports, "2026-12-07", null);
  assert.deepEqual(submittedReviewHistory(progress.weeks.map(row => row.calories)), reports.toReversed());
});
