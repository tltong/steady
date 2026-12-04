import assert from "node:assert/strict";
import test from "node:test";

import { estimateCalories, MealEstimateError } from "../functions/utils/llm/openai_util.js";
import { calorieProfile, compareCalories } from "../functions/features/calorie_review/domain/calorie_profile.js";

const fixturePhoto = new File(["fixture"], "meal.jpg", { type: "image/jpeg" });
const meals = [
  { meal: "breakfast", description: "Oats and fruit", calories: 350, low: 300, high: 420 },
  { meal: "lunch", description: "Rice and vegetables", calories: 420, low: 380, high: 490 },
  { meal: "dinner", description: "Curry and rice", calories: 560, low: 480, high: 650 },
];
const groups = [...meals.map(({ meal }) => ({ meal, photos: [fixturePhoto] })), { meal: "snacks", photos: [] }];

function providerResponse(text) {
  return Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text }] }] });
}

test("a completed three-meal estimate accepts formatting differences without losing the totals", async t => {
  const returned = [
    { ...meals[0], meal: " Breakfast ", calories: " 350 ", description: "Oats and sliced fruit. ".repeat(20) },
    meals[1], meals[2],
  ];
  const output = { meals: returned, calorieComment: "Estimated from the portions shown. ".repeat(20), nutritionComment: null,
    nutritionRating: "good", nutritionSuggestion: "Add beans for variety." };
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const { text } = JSON.parse(options.body);
    const schema = text.format.schema.properties.meals;
    assert.equal(schema.minItems, 3);
    assert.equal(schema.maxItems, 3);
    assert.equal(schema.items.properties.calories.minimum, 0);
    return providerResponse("```json\n" + JSON.stringify(output) + "\n```");
  });
  const estimate = await estimateCalories("fixture-key", groups);
  assert.equal(estimate.calories, 1330);
  assert.equal(estimate.low, 1160);
  assert.equal(estimate.high, 1560);
  assert.equal(estimate.meals[0].meal, "breakfast");
  assert.ok(estimate.meals[0].description.length <= 240);
  assert.ok(estimate.calorieComment.length <= 450);
  assert.equal(estimate.nutritionComment, "");
  assert.equal(estimate.nutritionRating, "good");
  assert.equal(estimate.nutritionSuggestion, "Add beans for variety.");
  assert.deepEqual(estimate.meals[3], { meal: "snacks", skipped: true });
});

test("any three valid details can be used for a comparison", () => {
  const year = 2026;
  const profile = { birthYear: 1990, height: 171, weight: 78, sex: "female", activity: "medium" };
  const fields = Object.keys(profile);
  for (const [index, field] of fields.entries()) {
    for (const omitted of fields.slice(index + 1)) {
      const partial = { ...profile };
      delete partial[field];
      delete partial[omitted];
      assert.ok(calorieProfile(year).safeParse(partial).success);
      const comparison = compareCalories({ low: 1750, high: 2350 }, partial, year);
      assert.ok(comparison.maintenanceLow < comparison.maintenanceHigh);
      assert.equal(comparison.differenceLow, 1750 - comparison.maintenanceHigh);
      assert.equal(comparison.differenceHigh, 2350 - comparison.maintenanceLow);
      assert.equal(comparison.status, "uncertain");
    }
  }
  assert.equal(calorieProfile(year).safeParse({ height: 171, weight: 78 }).success, false);
  assert.equal(calorieProfile(year).safeParse({ birthYear: 2018, height: 171, weight: 78 }).success, false);
  assert.equal(calorieProfile(year).safeParse({ ...profile, age: 36 }).success, false);
});

test("comparison ranges distinguish a deficit, a surplus and overlapping needs", () => {
  const year = 2026;
  const partial = { birthYear: 1990, height: 171, weight: 78 };
  const exact = { ...partial, sex: "female", activity: "medium" };
  assert.equal(compareCalories({ low: 800, high: 1100 }, partial, year).status, "below");
  assert.equal(compareCalories({ low: 3300, high: 3800 }, partial, year).status, "above");
  assert.equal(compareCalories({ low: 1800, high: 3000 }, partial, year).status, "uncertain");
  const comparison = compareCalories({ low: 1100, high: 1300 }, exact, year);
  assert.equal(comparison.maintenance, comparison.maintenanceHigh);
  assert.equal(comparison.maintenance, comparison.maintenanceLow);
  const { birthYear, ...details } = exact;
  const legacy = calorieProfile(year).parse({ ...details, age: year - birthYear });
  assert.deepEqual(compareCalories({ low: 1100, high: 1300 }, legacy, year), comparison);
});

test("invalid calorie values and duplicate meals still fail validation", async t => {
  t.mock.method(console, "warn", () => {});
  const cases = [
    [{ ...meals[0], calories: "-350" }, meals[1], meals[2]],
    [{ ...meals[0], low: 400 }, meals[1], meals[2]],
    [meals[0], meals[1], meals[1]],
  ];
  const fetch = t.mock.method(globalThis, "fetch", async () => providerResponse(""));
  for (const estimates of cases) {
    fetch.mock.mockImplementation(async () => providerResponse(JSON.stringify({ meals: estimates })));
    await assert.rejects(estimateCalories("fixture-key", groups), MealEstimateError);
  }
});
