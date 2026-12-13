export const coachCommentLimit = 1000;
export const reportWeek = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

export function normalizeCoachComment(value) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > coachCommentLimit) {
    throw new Error(`Enter a coach comment of up to ${coachCommentLimit} characters.`);
  }
  return text;
}

export const submittedReviewHistory = reviews => reviews
  .filter(review => review?.estimate && reportWeek(review.week) && reportWeek(review.day))
  .sort((left, right) => right.week.localeCompare(left.week));
