const { z } = require("zod");

const activityFactors = { low: 1.20, medium: 1.35, high: 1.50 };
const comparisonVersion = 2;
const ages = [18, 120];
const heights = [80, 260];
const weights = [20, 600];
const sexOffsets = { female: -161, male: 5 };

function calorieProfile(year) {
  return z.object({
    birthYear: z.number().int().min(year - ages[1]).max(year - ages[0]).optional(),
    age: z.number().int().min(ages[0]).max(ages[1]).optional(),
    height: z.number().min(heights[0]).max(heights[1]),
    weight: z.number().min(weights[0]).max(weights[1]),
    sex: z.enum(["female", "male"]),
    activity: z.enum(["low", "medium", "high"]),
  }).strict().refine(profile => (profile.age === undefined) !== (profile.birthYear === undefined));
}

function caloriesNeeded(weight, height, age, offset, activity) {
  // Mifflin–St Jeor resting expenditure, scaled by activity.
  const resting = 10 * weight + 6.25 * height - 5 * age + offset;
  return Math.round(resting * activity / 10) * 10;
}

function compareCalories(estimate, profile, year) {
  const age = profile.birthYear === undefined ? profile.age : year - profile.birthYear;
  const maintenance = caloriesNeeded(profile.weight, profile.height, age, sexOffsets[profile.sex], activityFactors[profile.activity]);
  if (maintenance < 800) return null;
  const difference = estimate.calories - maintenance;
  const status = difference < 0 ? "below" : difference > 0 ? "above" : "near";
  return { version: comparisonVersion, maintenance, difference, status };
}

module.exports = { calorieProfile, compareCalories, comparisonVersion };
