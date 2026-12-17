import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { beforePlanReview } from "../public/features/calorie_review/domain/review_access.js";
import { datesOfWeek } from "../public/features/programme/domain/diet-calendar.js";
import { memberEstimateAllowed } from "../functions/features/calorie_review/domain/estimate_eligibility.js";

const calendar = { monday: "2026-12-14", today: "2026-12-17" };
const scheduled = { start: "2026-12-21", revision: "new-revision" };
const active = { start: "2026-12-14", revision: "active-revision" };

test("before signing up for a plan or while waiting for Monday, review days stop at today", () => {
  for (const diet of [null, scheduled]) {
    const review = beforePlanReview(diet, calendar, datesOfWeek);
    assert.deepEqual(review.days, ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"]);
    assert.equal(memberEstimateAllowed(diet, { day: calendar.today, planRevision: review.revision }), true);
  }
  assert.equal(beforePlanReview(active, calendar, datesOfWeek), null);
  assert.equal(beforePlanReview(scheduled, { monday: scheduled.start, today: scheduled.start }, datesOfWeek), null);
});

test("pre-plan job cannot replace the active plan path, which still needs a matching revision", () => {
  assert.equal(memberEstimateAllowed(active, { day: calendar.today, planRevision: "before-plan" }), false);
  assert.equal(memberEstimateAllowed(scheduled, { day: scheduled.start, planRevision: "before-plan" }), false);
  assert.equal(memberEstimateAllowed(active, { day: calendar.today, planRevision: active.revision }), true);
  assert.equal(memberEstimateAllowed(active, { day: calendar.today, planRevision: "old-revision" }), false);
  assert.equal(memberEstimateAllowed(active, { day: "2026-12-13", planRevision: active.revision }), false);
  assert.equal(memberEstimateAllowed(null, { day: calendar.today, planRevision: "old-revision" }), false);
});

test("pre-plan jobs retain authenticated member and draft ownership rules", () => {
  const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
  const queue = rules.split("match /calorieReviews/{uid}/jobs/{week} {")[1].split("match /calorieReviews/")[0];
  assert.match(queue, /member\(uid\) && canQueue\(\) && baseJob/);
  assert.match(queue, /planRevision == "before-plan"/);
  assert.match(queue, /admin\(\) && request.resource.data.planRevision == null/);
  assert.match(queue, /data.revision == request.resource.data.revision/);
});
