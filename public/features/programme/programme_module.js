import { requireAccount, setOnboarding } from "../account/account_module.js";
import { currentUser } from "../../utils/firebase/auth.js";
import { coachProfileFor, readCoachLink, readCoachLinkHistory } from "../coach_links/coach_links_module.js";
import { readCalorieReviews } from "../calorie_review/calorie_review_module.js";
import { programmeCommitments } from "./application/commitments.js";
import { datesOfWeek, isPlanMonday, planCalendar } from "./domain/diet-calendar.js";
import { checkedDietRules } from "./domain/diet-progression.js";
import { emptyExerciseWeek } from "./domain/exercise-goals.js";
import { videosFor } from "./domain/exercise-videos.js";
import { levelsFor } from "./domain/levels.js";
import { progressReport } from "./domain/progress.js";
import { dietTimeline, exerciseTimeline, inMaintenance } from "./domain/timeline.js";
import { readTrainerLevels } from "./domain/trainer-model.js";
import {
  readAssignments, readAssignmentsForLink, readDatedRecords, readLevels, readOverrides, readPlan, readWeightEntries,
  saveAssignment, saveLevelOverride, saveLevelSettings, saveWeight, updatePlan, updateTracking,
} from "./infrastructure/programme_repository.js?v=coach-tabs-1";

export { datesOfWeek, isPlanMonday, planCalendar } from "./domain/diet-calendar.js";
export { emptyExerciseWeek, exerciseTargetDays } from "./domain/exercise-goals.js";
export { noonaCoaches } from "./domain/noona_coaches.js";

const tracks = ["diet", "exercise"];
const isTrack = value => tracks.includes(value);
export { readTrainerLevels, validId } from "./domain/trainer-model.js";
export { exerciseWorkoutsForEditor, requiredStepDays } from "./domain/exercise-goals.js";
export { addDays } from "./domain/diet-calendar.js";
export { effectiveCoachPlan, versionAt } from "./domain/timeline.js";
const newPlan = start => ({ start, revision: crypto.randomUUID(), logged: false });

function requireMember(account) {
  if (account.trainer) throw new Error("Sign in to your member account.");
  return account.id;
}

async function context(uid, now = new Date(), persist = true) {
  const calendar = planCalendar(now);
  const [original, settings, overrides, assignments, link, links] = await Promise.all([
    readPlan(uid), readLevels(), readOverrides(uid), readAssignments(uid), readCoachLink(uid), readCoachLinkHistory(uid),
  ]);
  const byId = new Map(links.map(link => [link.id, link]));
  const versions = Object.fromEntries(tracks.map(track => [track, assignments
    .filter(row => row.track === track && row.week <= calendar.firstMonday && byId.has(row.linkId))
    .map(row => {
      const linked = byId.get(row.linkId);
      return { ...row, trainerId: linked.trainerId, linkedAt: linked.startedAt,
        returnWeek: linked.endedAt ? planCalendar(new Date(linked.endedAt)).firstMonday : null };
    })]));
  const { current, gates, changed } = programmeCommitments(original, link, versions, now, newPlan);
  const plan = changed && persist ? await updatePlan(uid, stored =>
    programmeCommitments(stored, link, versions, now, newPlan).current) : current;
  return { plan, settings, overrides, versions, calendar, gates, link };
}

async function getHistory(uid, { plan, calendar, settings, versions, overrides, gates }, track) {
  const commitment = plan[track];
  if (!commitment || commitment.start > calendar.monday || (gates[track] && gates[track].state !== "paused")) return [];
  const filtered = overrides.filter(row => row.track === track);
  const definitions = levelsFor(settings, track);
  const args = [definitions, versions[track], filtered];
  if (track === "diet") {
    const days = await readDatedRecords(uid, commitment.revision, "dietDays");
    return dietTimeline(commitment.start, calendar.monday, days, ...args);
  }
  const [weeks, workouts] = await Promise.all([
    readDatedRecords(uid, commitment.revision, "exerciseWeeks"),
    readDatedRecords(uid, commitment.revision, "workouts"),
  ]);
  return exerciseTimeline({ startDate: commitment.start }, calendar.monday, weeks, workouts, ...args);
}

export async function calorieReviewDiet(uid, now, { draftOnly = false } = {}) {
  if (draftOnly) {
    const { monday, today } = planCalendar(now);
    const commitment = (await readPlan(uid))?.diet;
    if (!commitment || commitment.start > today) return null;
    return { days: datesOfWeek(monday).filter(day => day >= commitment.start && day <= today) };
  }
  const state = await context(uid, now);
  const commitment = state.plan.diet;
  if (state.gates.diet || !commitment || commitment.start > state.calendar.today) return null;
  const frame = (await getHistory(uid, state, "diet")).at(-1);
  if (!frame?.rules.length) return null;
  return {
    revision: commitment.revision,
    days: frame.days.filter(day => day.date <= state.calendar.today).map(day => day.date),
  };
}

async function showPlan(uid, state, track) {
  const { plan, calendar, gates, link } = state;
  const { today, firstMonday, refreshIn } = calendar;
  const linked = Boolean(link);
  if (gates[track]) return { ...gates[track], refreshIn, linked };
  const commitment = plan[track];
  if (!commitment) return { state: "choose", firstMonday, refreshIn };
  const { start, revision } = commitment;
  if (start > today) {
    return { state: "scheduled", start, revision, refreshIn, linked };
  }
  const [diet, exercise] = await (state.histories ??= Promise.all(tracks.map(kind => getHistory(uid, state, kind))));
  const frame = (track === "diet" ? diet : exercise).at(-1);
  if (!frame) throw new Error("Your plan is temporarily unavailable.");
  if (track === "diet" && !frame.rules.length) return { state: "rules-pending", refreshIn, linked };
  const coachProfile = frame.trainer ? await coachProfileFor(uid, frame.trainer.trainerId) : null;
  const minutes = frame.goal?.workoutMinutes ??
    (!frame.trainer ? frame.customExercise?.workouts.find(workout => workout.category === "cardio")?.minutes : undefined);
  return {
    ...frame, coachProfile, state: "active", revision, linked, maintenance: inMaintenance(diet.at(-1), exercise.at(-1)),
    days: frame.days.map(day => ({ ...day, editable: day.date <= today })),
    ...(track === "exercise" ? { videos: minutes ? videosFor(minutes) : [] } : {}), refreshIn,
  };
}

const conflict = message => Object.assign(new Error(message), { status: 409 });

export async function loadMemberPlanSnapshot(memberId, signedInAccount) {
  const account = signedInAccount ?? await requireAccount();
  if (account.id !== memberId || (signedInAccount && (await currentUser())?.uid !== memberId)) {
    throw Object.assign(new Error("Sign in to open your plan."), { status: 401 });
  }
  const uid = requireMember(account);
  const now = new Date();
  const state = await context(uid, now);
  return {
    linked: Boolean(state.link),
    refreshAt: now.getTime() + state.calendar.refreshIn,
    async read(track) {
      if (!isTrack(track)) throw new Error("Choose a plan.");
      if ((await currentUser())?.uid !== uid) {
        throw Object.assign(new Error("Sign in to open your plan."), { status: 401 });
      }
      return showPlan(uid, state, track);
    },
  };
}

async function changeDiet(uid, plan, change, today) {
  const days = datesOfWeek(plan.week).filter(date => date <= today);
  const selected = change.action === "week" ? days : [change.date];
  const checked = change.action === "week" ? change.checked ?? true : change.checked;
  if (!["day", "week"].includes(change.action) || typeof checked !== "boolean" || selected.some(date => !days.includes(date))) {
    throw new Error("Choose today or an earlier day this week.");
  }
  const ruleCodes = plan.rules.map(rule => rule.code);
  if (change.rule !== undefined && !ruleCodes.includes(change.rule)) throw new Error("Choose one of this week’s diet rules.");
  const [result] = await updateTracking(uid, plan.revision, "diet", "dietDays", selected, records =>
    selected.map((date, index) => {
      const codes = change.rule === undefined ? new Set(checked ? ruleCodes : []) : new Set(checkedDietRules(records[index], plan.rules));
      if (change.rule !== undefined) {
        if (checked) codes.add(change.rule);
        else codes.delete(change.rule);
      }
      const completed = ruleCodes.length ? codes.size === ruleCodes.length : checked;
      return { date, checkedRules: Object.fromEntries([...codes].map(code => [code, true])), completed };
    }));
  if (change.action === "week") return { dates: selected };
  if (change.rule === undefined) return { date: change.date, checked };
  return { date: change.date, checkedRules: Object.keys(result.checkedRules), completed: result.completed };
}

async function changeExercise(uid, plan, change, today) {
  const { action, date, metric, checked, session, workout, delta } = change;
  const custom = plan.customExercise;
  const index = datesOfWeek(plan.week).indexOf(date);
  if (action === "workout") {
    const target = custom?.workouts.find(entry => entry.id === workout);
    if (!target || !Number.isInteger(session) || session < 1 || session > target.times ||
        typeof checked !== "boolean" || index < 0 || date > today) {
      throw new Error("Choose an assigned workout session and a date from this week.");
    }
    await updateTracking(uid, plan.revision, "exercise", "workouts", [`${plan.week}-${workout}-${session}`],
      () => [checked ? { week: plan.week, workout, session, date } : null]);
    return showPlan(uid, await context(uid), "exercise");
  }
  if (action === "count") {
    if (custom || metric !== "workouts" || ![1, -1].includes(delta)) throw new Error("Add or remove one session at a time.");
  } else if (action !== "day" || !["steps", "walks"].includes(metric) || date > today ||
      index < 0 || typeof checked !== "boolean") {
    throw new Error("Choose an activity for today or an earlier day this week.");
  } else if ((metric === "walks" && !(custom?.walkMinutes ?? plan.goal?.walkMinutes)) ||
      (metric === "steps" && custom && !custom.steps)) {
    throw new Error("That activity is not assigned this week.");
  }
  const [updated] = await updateTracking(uid, plan.revision, "exercise", "exerciseWeeks", [plan.week], ([record]) => {
    const current = record ?? { ...emptyExerciseWeek, week: plan.week };
    const bit = 1 << index;
    const value = action === "count" ? Math.max(0, current[metric] + delta)
      : checked ? current[metric] | bit : current[metric] & ~bit;
    return [{ ...current, [metric]: value }];
  });
  return action === "count" ? { value: updated[metric] } : { checked };
}

export async function programme(track, change) {
  const account = await requireAccount();
  const uid = requireMember(account);
  const state = await context(uid);
  if (!change) return showPlan(uid, state, track);
  if (change.action === "start") {
    if (!isPlanMonday(change.date, state.calendar.firstMonday)) throw new Error("Choose an upcoming Monday.");
    if (state.link) throw conflict("Your coach sets your plan start dates.");
    const plan = newPlan(change.date);
    await updatePlan(uid, existing => existing?.diet || existing?.exercise ? undefined : { diet: plan, exercise: plan });
    return showPlan(uid, await context(uid), track);
  }
  if (change.action === "reset-plan") {
    if (state.link) throw conflict("Your coach sets your plan start dates.");
    await updatePlan(uid, current => {
      if (!current?.diet && !current?.exercise) return undefined;
      if (change.revision !== current?.[track]?.revision) throw conflict("Your plan has changed. Review it before resetting.");
      return null;
    });
    return showPlan(uid, await context(uid), track);
  }
  const plan = await showPlan(uid, state, track);
  if (plan.state !== "active") throw conflict("Tracking opens when your plan starts.");
  if (change.week !== plan.week || ((track === "exercise" || change.revision !== undefined) && change.revision !== plan.revision)) {
    throw conflict("Your plan or week has changed. Please try again.");
  }
  return track === "diet" ? changeDiet(uid, plan, change, state.calendar.today)
    : changeExercise(uid, plan, change, state.calendar.today);
}

function trackingStart(state, track) {
  return state.gates[track] && state.gates[track].state !== "paused" ? null : state.plan[track]?.start ?? null;
}

async function buildProgress(uid, persist) {
  const now = new Date();
  const [state, weights, calories] = await Promise.all([
    context(uid, now, persist), readWeightEntries(uid), readCalorieReviews(uid),
  ]);
  const { monday, today } = state.calendar;
  const [diet, exercise] = await Promise.all(tracks.map(track => getHistory(uid, state, track)));
  const report = progressReport(monday, today, state.gates, diet, exercise, weights, calories,
    trackingStart(state, "diet"), trackingStart(state, "exercise"));
  return { ...report, refreshAt: now.getTime() + state.calendar.refreshIn };
}

export async function memberProgress(uid) {
  return buildProgress(uid, (await requireAccount()).id === uid);
}

export async function progress() {
  return buildProgress(requireMember(await requireAccount()), true);
}

export async function weight(change) {
  const uid = requireMember(await requireAccount());
  const state = await context(uid);
  const { monday } = state.calendar;
  const firstWeek = tracks.map(track => trackingStart(state, track)).filter(Boolean).sort()[0] ?? null;
  const latestWeek = firstWeek && firstWeek <= monday ? monday : null;
  if (change) {
    const { period, weight } = change;
    if (period !== "start" && (!latestWeek || !isPlanMonday(period, firstWeek) || period > latestWeek)) {
      throw new Error("Choose a Monday between your plan start and this week.");
    }
    if (weight !== null && (!Number.isFinite(weight) || weight < 1 || weight > 1000)) {
      throw new Error("Enter a weight in kilograms.");
    }
    await saveWeight(uid, period, weight === null ? null : Math.round(weight * 1000));
  }
  return { firstWeek, latestWeek, entries: await readWeightEntries(uid) };
}

export async function welcome(change) {
  const account = await requireAccount();
  if (account.trainer || !account.onboarding) return { stage: "done" };
  const coach = await coachProfileFor(account.id);
  if (!change) return coach ? { stage: "trainer", coach } : { stage: account.onboarding };
  if (change.action === "oppa" && !coach) {
    await setOnboarding(account, "oppa");
    return { stage: "oppa" };
  }
  if (change.action === "finish" && (change.plan === "trainer" ? coach : account.onboarding === "oppa" && !coach)) {
    await setOnboarding(account, null);
    return { stage: "done" };
  }
  throw conflict("Your coach selection changed. Reload to continue.");
}

export async function defaultLevels(track, week = planCalendar(new Date()).firstMonday) {
  return levelsFor(await readLevels(), track)(week);
}

export async function changeDefaultLevels(track, levels, ids) {
  if (!(await requireAccount()).admin || !isTrack(track)) throw new Error("Admin access is required.");
  const { firstMonday: week } = planCalendar(new Date());
  if (!Array.isArray(levels) || !levels.length || levels.length > 12 ||
      !Array.isArray(ids) || ids.length !== levels.length || !ids.every(Number.isInteger) || new Set(ids).size !== ids.length) {
    throw new Error("Choose valid levels.");
  }
  await saveLevelSettings({ track, week, definition: { ids, levels } });
}

export async function setMemberLevel(uid, track, level) {
  if (!(await requireAccount()).admin || !isTrack(track)) throw new Error("Admin access is required.");
  const { firstMonday } = planCalendar(new Date());
  if (!(await defaultLevels(track)).ids.includes(level)) throw new Error("Choose a valid level.");
  await saveLevelOverride(uid, track, firstMonday, level);
}

export async function memberAssignments(uid, linkId) {
  return linkId ? readAssignmentsForLink(uid, linkId) : readAssignments(uid);
}

export async function assignMemberPlan(uid, link, { track, week, levels, startingLevel, planName, sourcePlanId, newPlan, expectedRevision }) {
  if (!isTrack(track) || !isPlanMonday(week, planCalendar(new Date()).firstMonday)) throw new Error("Choose a valid programme date.");
  const normalized = levels === null ? null : readTrainerLevels(track, levels);
  if (levels !== null && !normalized) throw new Error("Enter a valid coach plan.");
  return saveAssignment(uid, {
    track, week, linkId: link.id, trainerId: link.trainerId, definition: normalized === null ? null : JSON.stringify(normalized),
    startingLevel: startingLevel ?? null, planName: planName ?? null, sourcePlanId: sourcePlanId ?? null,
    newPlan: Boolean(newPlan), revision: crypto.randomUUID(),
  }, expectedRevision);
}
