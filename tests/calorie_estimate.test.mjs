import assert from "node:assert/strict";
import test from "node:test";

import { estimateCalories, MealEstimateError } from "../functions/utils/llm/openai_util.js";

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
  const output = { meals: returned, calorieComment: "Estimated from the portions shown. ".repeat(20), nutritionComment: null };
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
  assert.deepEqual(estimate.meals[3], { meal: "snacks", skipped: true });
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
