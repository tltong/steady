import assert from "node:assert/strict";
import test from "node:test";
import { mealPhotoErrorCode, mealPhotoTimeout } from "../public/features/calorie_review/domain/meal_photo_error.js";

test("meal photo diagnostic distinguishes common download and decode failures", () => {
  for (const [input, expected] of [
    ["storage/object-not-found", "photo-not-found"],
    ["storage/unauthenticated", "photo-sign-in"],
    ["storage/unauthorized", "photo-access-denied"],
    ["storage/retry-limit-exceeded", "photo-timeout"],
    [mealPhotoTimeout, "photo-timeout"],
  ]) {
    assert.equal(mealPhotoErrorCode({ code: input }, "download"), expected);
  }
  assert.equal(mealPhotoErrorCode(new Error("Invalid image"), "decode"), "photo-decode");
});

test("meal photo diagnostic does not display private paths or unknown raw errors", () => {
  assert.equal(mealPhotoErrorCode({ code: "unexpected/private-account-path", message: "private-photo-path" }), "photo-download");
  assert.equal(mealPhotoErrorCode(null), "photo-download");
});
