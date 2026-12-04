const { defineSecret } = require("firebase-functions/params");
const openai = require("./openai_util.js");

const openAiKey = defineSecret("OPENAI_API_KEY");

function key() {
  const value = openAiKey.value();
  if (!value) throw new Error("OpenAI secret is unavailable.");
  return value;
}

module.exports = {
  openAiKey,
  estimateCalories: (groups, note) => openai.estimateCalories(key(), groups, note),
  generateCoachPhoto: (reference, prompt) => openai.generateCoachPhoto(key(), reference, prompt),
  MealEstimateError: openai.MealEstimateError,
};
