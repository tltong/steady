import assert from "node:assert/strict";
import test from "node:test";
import {
  coachCommentLimit, normalizeCoachComment, submittedReviewHistory,
} from "../public/features/calorie_review/domain/coach_comments.js";

test("history keeps submitted weeks in newest-first order without changing the original list", () => {
  const first = { week: "2026-11-23", day: "2026-11-25", estimate: { calories: 1800 } };
  const last = { week: "2026-12-07", day: "2026-12-08", estimate: { coverage: "partial" } };
  const drafts = [{ week: "2026-11-30", day: "2026-12-01" }, { estimate: {} }, null];
  const all = [first, ...drafts, last];
  assert.deepEqual(submittedReviewHistory(all), [last, first]);
  assert.equal(all[0], first);
});

test("coach comments are required, bounded and preserve plain text and line breaks", () => {
  assert.equal(normalizeCoachComment("  <strong>More water.</strong>\nGood start!  "),
    "<strong>More water.</strong>\nGood start!");
  assert.equal(normalizeCoachComment("x".repeat(coachCommentLimit)).length, coachCommentLimit);
  for (const invalid of [null, {}, "   ", "x".repeat(coachCommentLimit + 1)]) {
    assert.throws(() => normalizeCoachComment(invalid), /Enter a coach comment/);
  }
});
