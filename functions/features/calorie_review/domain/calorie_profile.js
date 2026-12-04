const { z } = require("zod");

const activityFactors = { low: 1.4, medium: 1.65, high: 1.9 };
const ages = [18, 120];
const heights = [80, 260];
const weights = [20, 600];
const sexOffsets = { female: -161, male: 5 };

function calorieProfile(year) {
  return z.object({
    birthYear: z.number().int().min(year - ages[1]).max(year - ages[0]).optional(),
    age: z.number().int().min(ages[0]).max(ages[1]).optional(),
    height: z.number().min(heights[0]).max(heights[1]).optional(),
    weight: z.number().min(weights[0]).max(weights[1]).optional(),
    sex: z.enum(["female", "male"]).optional(),
    activity: z.enum(["low", "medium", "high"]).optional(),
  }).strict().refine(profile => (profile.age === undefined || profile.birthYear === undefined) &&
    Object.values(profile).filter(value => value !== undefined).length >= 3);
}

function caloriesNeeded(weight, height, age, offset, activity) {
  // Mifflin–St Jeor resting expenditure, scaled by activity.
  const resting = 10 * weight + 6.25 * height - 5 * age + offset;
  return Math.round(resting * activity / 10) * 10;
}

function compareCalories(estimate, profile, year) {
  const age = profile.birthYear === undefined ? profile.age : year - profile.birthYear;
  const factor = activityFactors[profile.activity];
  const offset = sexOffsets[profile.sex];
  const lowerEstimate = caloriesNeeded(profile.weight ?? weights[0], profile.height ?? heights[0],
    age ?? ages[1], offset ?? sexOffsets.female, factor ?? activityFactors.low);
  const maintenanceHigh = caloriesNeeded(profile.weight ?? weights[1], profile.height ?? heights[1],
    age ?? ages[0], offset ?? sexOffsets.male, factor ?? activityFactors.high);
  if (maintenanceHigh < 800) return null;
  const maintenanceLow = Math.max(800, lowerEstimate);
  const differenceLow = estimate.low - maintenanceHigh;
  const differenceHigh = estimate.high - maintenanceLow;
  const status = differenceHigh < 0 ? "below" : differenceLow > 0 ? "above" : "uncertain";
  return {
    ...(maintenanceLow === maintenanceHigh ? { maintenance: maintenanceLow } : {}),
    maintenanceLow, maintenanceHigh, differenceLow, differenceHigh, status,
  };
}

module.exports = { calorieProfile, compareCalories };
