"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.calorieProfile = void 0;
exports.compareCalories = compareCalories;
const zod_1 = require("zod");
const activityFactors = { low: 1.4, medium: 1.65, high: 1.9 };
exports.calorieProfile = zod_1.z.object({
    age: zod_1.z.number().int().min(18).max(120),
    height: zod_1.z.number().min(80).max(260),
    weight: zod_1.z.number().min(20).max(600),
    sex: zod_1.z.enum(["female", "male"]),
    activity: zod_1.z.enum(["low", "medium", "high"]),
});
function compareCalories(estimate, profile) {
    // Mifflin–St Jeor estimates resting energy expenditure. The activity factor approximates daily expenditure.
    const resting = 10 * profile.weight + 6.25 * profile.height - 5 * profile.age + (profile.sex === "male" ? 5 : -161);
    const maintenance = Math.round(resting * activityFactors[profile.activity] / 10) * 10;
    // Compare the food estimate's range with a buffer around estimated maintenance.
    const status = estimate.high < maintenance * 0.9 ? "below" : estimate.low > maintenance * 1.1 ? "above" : "near";
    return { maintenance, status };
}
