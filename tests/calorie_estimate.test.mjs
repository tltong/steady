import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { estimateCalories, MealEstimateError } from "../functions/utils/llm/openai_util.js";
import { calorieProfile, compareCalories } from "../functions/features/calorie_review/domain/calorie_profile.js";
import { prepareMealPhotoPreviews } from "../functions/features/calorie_review/infrastructure/meal_photo_previews.js";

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
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const { text, input, model, reasoning, store } = JSON.parse(options.body);
    assert.equal(url, "https://api.openai.com/v1/responses");
    assert.equal(model, "gpt-6.1-terra");
    assert.deepEqual(reasoning, { effort: "low" });
    assert.equal(store, false);
    assert.equal(text.format.strict, true);
    const images = input[0].content.filter(item => item.type === "input_image");
    assert.equal(images.length, 3);
    assert.ok(images.every(item => item.image_url.startsWith("data:image/jpeg;base64,")));
    assert.match(input[0].content[0].text, /Leave out discussion of photo quality, uncertainty, and portion or serving sizes/);
    assert.match(input[0].content[0].text, /nutrition comment must explain what earned the rating/i);
    assert.match(input[0].content[0].text, /Name specific eating choices in the logged meals/i);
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

test("invalid meals are saved separately from skipped meals and excluded from calorie totals", async t => {
  const invalid = { ...meals[0], status: "invalid", description: "No food" };
  const water = { ...meals[2], status: "estimated", description: "Water", calories: 0, low: 0, high: 0 };
  const unclear = { ...meals[1], description: "Unclear" };
  let returnedMeals = [invalid, meals[1], water];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const { text } = JSON.parse(options.body);
    assert.ok(text.format.schema.properties.meals.items.required.includes("status"));
    return providerResponse(JSON.stringify({ meals: returnedMeals, nutritionRating: "good", nutritionComment: "Vegetables add variety." }));
  });
  const partial = await estimateCalories("fixture-key", groups);
  assert.equal(partial.coverage, "partial");
  assert.deepEqual([partial.calories, partial.low, partial.high], [420, 380, 490]);
  assert.deepEqual(partial.meals[0], { meal: "breakfast", invalid: true });
  assert.deepEqual(partial.meals[2], { meal: "dinner", description: "Water", calories: 0, low: 0, high: 0 });
  assert.deepEqual(partial.meals[3], { meal: "snacks", skipped: true });

  returnedMeals = [invalid, unclear, { ...water, status: "invalid" }];
  const none = await estimateCalories("fixture-key", groups);
  assert.equal(none.coverage, "none");
  assert.deepEqual(none.meals.slice(0, 3), meals.map(({ meal }) => ({ meal, invalid: true })));
  assert.equal(none.nutritionRating, undefined);
  assert.equal(none.nutritionComment, "");
});

test("meal photo previews are bounded WebP images grouped in upload order", async t => {
  const invalid = new File(["invalid"], "photo.webp", { type: "image/webp" });
  const assets = new URL("../public/assets/", import.meta.url);
  const [toast, oats] = await Promise.all(["avocado-toast", "microwave-oats"].map(async name => {
    return new File([await readFile(new URL(`gourmet-${name}-serve.webp`, assets))], `${name}.webp`, { type: "image/webp" });
  }));
  const warn = t.mock.method(console, "warn", () => {});
  const previews = await prepareMealPhotoPreviews([
    { meal: "breakfast", photos: [toast, invalid, oats], ids: ["toast", "invalid", "oats"] },
    { meal: "lunch", photos: [oats], ids: ["lunch-oats"] },
    { meal: "snacks", photos: [], ids: [] },
  ]);
  assert.deepEqual(Object.keys(previews), ["breakfast", "lunch"]);
  assert.equal(previews.breakfast.length, 2);
  assert.deepEqual(previews.breakfast.map(photo => photo.id), ["toast", "oats"]);
  assert.notEqual(previews.breakfast[0].thumbnail, previews.breakfast[1].thumbnail);
  assert.deepEqual(previews.lunch, [{ id: "lunch-oats", thumbnail: previews.breakfast[1].thumbnail }]);
  assert.equal(warn.mock.callCount(), 1);
  for (const { thumbnail } of previews.breakfast) {
    const image = Buffer.from(thumbnail, "base64");
    assert.equal(image.toString("ascii", 8, 12), "WEBP");
    assert.ok(image.length <= 40_000);
  }
});

const year = 2026;
const completeProfile = { birthYear: 1996, height: 170, weight: 70, sex: "male", activity: "medium" };

test("maintenance comparison requires all five details", () => {
  const schema = calorieProfile(year);
  for (const missing of Object.keys(completeProfile)) {
    const partial = { ...completeProfile };
    delete partial[missing];
    assert.equal(schema.safeParse(partial).success, false, missing);
  }
  assert.equal(schema.safeParse({ ...completeProfile, birthYear: 2018 }).success, false);
  assert.equal(schema.safeParse({ ...completeProfile, activity: "unknown" }).success, false);
  assert.equal(schema.safeParse({ ...completeProfile, age: 30 }).success, false);
  assert.ok(schema.safeParse(completeProfile).success);
});

test("all three activity levels use the displayed rounded maintenance for the comparison", () => {
  const estimate = { calories: 2180, low: 1400, high: 2600 };
  const expected = [
    { activity: "low", maintenance: 1940, difference: 240, status: "above" },
    { activity: "medium", maintenance: 2180, difference: 0, status: "near" },
    { activity: "high", maintenance: 2430, difference: -250, status: "below" },
  ];
  for (const { activity, ...result } of expected) {
    const comparison = compareCalories(estimate, { ...completeProfile, activity }, year);
    assert.deepEqual(comparison, { version: 2, ...result });
    assert.equal(comparison.difference, estimate.calories - comparison.maintenance);
  }
  const { birthYear, ...details } = completeProfile;
  const legacy = calorieProfile(year).parse({ ...details, age: year - birthYear });
  assert.deepEqual(compareCalories(estimate, legacy, year), compareCalories(estimate, completeProfile, year));
  assert.deepEqual(estimate, { calories: 2180, low: 1400, high: 2600 });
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

test("an unavailable model returns a retryable error that preserves the saved-photo guidance", async t => {
  t.mock.method(console, "warn", () => {});
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: { code: "model_not_found" } }, { status: 404 }));
  await assert.rejects(estimateCalories("fixture-key", groups), {
    message: "The calorie estimate service can’t access its model. Your meal photos are saved.",
  });
});
