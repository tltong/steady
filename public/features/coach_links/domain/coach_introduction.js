export const COACH_INTRODUCTION_LIMIT = 500;

export function validateCoachIntroduction(input) {
  if (typeof input !== "string" || input.length > COACH_INTRODUCTION_LIMIT) {
    throw new Error("Enter an introduction of up to 500 characters.");
  }
  return input.trim();
}
