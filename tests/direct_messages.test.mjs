import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { directMessageDraft, photoBytes } from "../public/features/coach_messages/domain/direct_message.js";
const require = createRequire(import.meta.url);
const { validDirectMessage, recipientsFor } = require("../functions/features/coach_messages/domain/direct_message.js");

test("selected recipients are deduplicated and unrelated students excluded; all targets active links", () => {
  const linked = ["student-A", "student-B"];
  assert.deepEqual(recipientsFor({ audience: "all" }, linked), linked);
  assert.deepEqual(recipientsFor({ audience: "selected", selected: ["student-A", "student-A", "other"] }, linked), ["student-A"]);
});

test("coach messages validate plain text, photo count and selected student IDs", () => {
  const photo = new File([new Uint8Array(24)], "food.webp", { type: "image/webp" });
  const input = { title: "  Hello ", body: " <b>Everyone</b> ", audience: "selected", selected: ["student_A", "student_A"], photos: [photo, photo, photo] };
  assert.deepEqual(directMessageDraft(input), { title: "Hello", body: "<b>Everyone</b>", audience: "selected", selected: ["student_A"], photos: input.photos });
  assert.throws(() => directMessageDraft({ ...input, photos: [...input.photos, photo] }), /three/);
  assert.throws(() => directMessageDraft({ ...input, selected: ["users/student_A"] }), /linked student/);
  assert.throws(() => directMessageDraft({ ...input, title: "" }), /title/);
  const e = { ...directMessageDraft(input), photoCount: 3, state: "queued" };
  const id = crypto.randomUUID();
  assert.equal(validDirectMessage(e, id), true);
  assert.equal(validDirectMessage({ ...e, photoCount: 4 }, id), false);
  assert.equal(validDirectMessage({ ...e, audience: "all" }, id), false);
});

test("the uploaded coach-message photo limit is exactly 1 MB", () => {
  const draft = { title: "Photo", body: "Training tips", audience: "all", selected: [] };
  const photo = size => new File([new Uint8Array(size)], "training.jpg", { type: "image/jpeg" });
  assert.equal(photoBytes, 1_000_000);
  assert.doesNotThrow(() => directMessageDraft({ ...draft, photos: [photo(photoBytes)] }));
  assert.throws(() => directMessageDraft({ ...draft, photos: [photo(photoBytes + 1)] }), /1 MB/);
});
