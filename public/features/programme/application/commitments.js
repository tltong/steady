import { malaysiaDate, planCalendar } from "../domain/diet-calendar.js";
import { coachGate, firstCoachWeek } from "../domain/coach_plan.js";
import { effectiveCoachPlan, versionAt } from "../domain/timeline.js";

export function programmeCommitments(plan, link, versions, now, createPlan) {
  const { today, monday, firstMonday } = planCalendar(now);
  const tracks = ["diet", "exercise"];
  const current = { ...plan };
  let changed = false;
  for (const track of tracks) {
    const version = firstCoachWeek(versions[track], monday);
    if (!version) continue;
    const prior = plan?.[track];
    if (!prior || (prior.start !== version.week && !prior.logged &&
        prior.start > malaysiaDate(new Date(version.linkedAt)))) {
      current[track] = prior ? { ...prior, start: version.week } : createPlan(version.week);
      changed = true;
    }
  }
  const hasCoachPlans = tracks.some(track => effectiveCoachPlan(versionAt(versions[track], monday), monday));
  if (!link && !hasCoachPlans && Boolean(current.diet) !== Boolean(current.exercise)) {
    const missing = current.diet ? "exercise" : "diet";
    const start = (current.diet ?? current.exercise).start;
    current[missing] = createPlan(start >= today ? start : firstMonday);
    changed = true;
  }
  const gates = Object.fromEntries(tracks.map(track => [
    track, coachGate(versions[track], link, current[track]?.start, monday, firstMonday),
  ]));
  return { current, gates, changed };
}
