export const beforePlanRevision = "before-plan";

export function beforePlanReview(commitment, calendar, datesOfWeek) {
  if (commitment && commitment.start <= calendar.today) return null;
  return {
    revision: beforePlanRevision,
    days: datesOfWeek(calendar.monday).filter(day => day <= calendar.today),
  };
}
