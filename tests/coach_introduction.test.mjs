import assert from "node:assert/strict";
import test from "node:test";
import {
  COACH_INTRODUCTION_LIMIT, validateCoachIntroduction,
} from "../public/features/coach_links/domain/coach_introduction.js";

test("coach introductions are optional plain text and preserve internal line breaks", () => {
  assert.equal(validateCoachIntroduction("  "), "");
  assert.equal(validateCoachIntroduction("  Hi!\nI coach beginners.  "), "Hi!\nI coach beginners.");
  assert.equal(validateCoachIntroduction("<b>Hi</b>"), "<b>Hi</b>");
});

test("coach introduction enforces a 500-character bound for the form and writes", () => {
  assert.equal(COACH_INTRODUCTION_LIMIT, 500);
  const maximum = "a".repeat(COACH_INTRODUCTION_LIMIT);
  assert.equal(validateCoachIntroduction(maximum), maximum);
  assert.throws(() => validateCoachIntroduction(maximum + "a"), /500 characters/);
  assert.throws(() => validateCoachIntroduction({ text: "hi" }), /500 characters/);
});
