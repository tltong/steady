import { changeCoachMedia, coachMedia, copyDefaultWorkoutPhoto, ownsWorkoutPhotos } from "../coach_media/coach_media_module.js?v=coach-plans-1";
import { readAccountProfile, requireAccount } from "../account/account_module.js";
import {
  coachDetails, disconnectCoach, inviteAction, linkedMemberProfiles, linkedStudentLinks,
  COACH_INTRODUCTION_LIMIT, prepareCoach, readCoachLink, saveCoachIdentity,
} from "../coach_links/coach_links_module.js?v=coach-intro-1";
import {
  assignMemberPlan, defaultLevels, effectiveCoachPlan, exerciseWorkoutsForEditor,
  memberAssignments, memberProgress, planCalendar, readTrainerLevels, requiredStepDays, validId, versionAt,
} from "../programme/programme_module.js?v=custom-workouts-1";
import { listPlans, readSavedPlan, updateSavedPlan } from "./infrastructure/coach_plan_repository.js";

export { COACH_INTRODUCTION_LIMIT };

const tracks = ["diet", "exercise"];
const isTrack = track => tracks.includes(track);

async function defaultCoachPlan(track, week, includePhotos = false) {
  const { levels } = await defaultLevels(track, week);
  if (track === "diet") return levels.map(rules => ({
    id: crypto.randomUUID(), threshold: 80, rules: rules.map(({ text }) => ({ code: crypto.randomUUID(), text })),
  }));
  return levels.map(level => ({
    id: crypto.randomUUID(), steps: level.steps, stepDays: requiredStepDays(level),
    walkMinutes: 0, walkTarget: 80,
    workouts: exerciseWorkoutsForEditor(level).map(({ photos, ...workout }) => ({
      ...workout, id: crypto.randomUUID(), ...(includePhotos && photos?.length ? { photos } : {}),
    })),
  }));
}

async function adoptDefaultPlan(uid, track) {
  const { firstMonday } = planCalendar(new Date());
  const levels = await defaultCoachPlan(track, firstMonday, true);
  if (track === "diet" && !levels[0]?.rules.length) {
    throw new Error("An admin needs to set up the default diet plan before you can adopt it.");
  }
  const id = crypto.randomUUID();
  const plan = { id, name: `Default ${track} plan`, levels, revision: crypto.randomUUID() };
  const copies = new Map();
  try {
    if (track === "exercise") {
      const workouts = levels.flatMap(level => level.workouts);
      for (const photo of new Set(workouts.flatMap(workout => workout.photos ?? []))) {
        const copy = await copyDefaultWorkoutPhoto(uid, photo);
        if (copy) copies.set(photo, copy);
      }
      for (const workout of workouts) {
        const photos = (workout.photos ?? []).flatMap(photo => copies.get(photo) ?? []);
        if (photos.length) workout.photos = photos;
        else delete workout.photos;
      }
    }
    await updateSavedPlan(uid, track, id, null, plan);
    return plan;
  } catch (error) {
    await Promise.allSettled([...copies.values()].map(copy => changeCoachMedia(uid, `workout-${copy}`, "DELETE")));
    throw error;
  }
}

async function memberHome(account) {
  const link = await readCoachLink(account.id);
  const { monday, firstMonday } = planCalendar(new Date());
  const assignments = link ? await memberAssignments(account.id) : [];
  const scheduled = assignments.some(row => row.linkId === link?.id && row.week === firstMonday && row.definition);
  const pending = tracks.some(track => {
    const entries = assignments.filter(row => row.track === track);
    const version = versionAt(entries, firstMonday);
    return version?.week === firstMonday && version.definition === null && versionAt(entries, monday)?.definition;
  });
  return {
    profile: link ? await coachDetails(link.trainerId) : null, linkId: link?.id ?? null,
    studentName: link ? account.greetingName || account.username : undefined, coachTeam: account.coachTeam,
    returnMonday: pending ? firstMonday : null, scheduledMonday: scheduled ? firstMonday : null,
  };
}

function sharePending(load) {
  let pending;
  return () => pending ??= load().finally(() => { pending = undefined; });
}

async function plansForLink(link, monday, firstMonday) {
  const all = await memberAssignments(link.studentId, link.id);
  return tracks.flatMap(track => {
    const versions = all.filter(row => row.track === track);
    const current = versionAt(versions, monday);
    const next = versionAt(versions, firstMonday);
    return [...new Set([current, next])].filter(row => row?.definition)
      .map(row => ({ track, name: row.planName, week: row.week, scheduled: row.week > monday, sourcePlanId: row.sourcePlanId }));
  });
}

function studentPlanCounts(students, track) {
  const counts = new Map();
  for (const student of students) {
    const ids = new Set(student.plans.filter(plan => plan.track === track).map(plan => plan.sourcePlanId));
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

export function coachDashboard(account) {
  if (!account?.trainer || !account.id) throw new Error("Sign in to your coach account.");
  const uid = account.id;
  const studentLinks = sharePending(() => linkedStudentLinks(uid));
  const students = sharePending(async () => linkedMemberProfiles(await studentLinks()));
  const studentPlans = sharePending(async () => {
    const { monday, firstMonday } = planCalendar(new Date());
    const [roster, summaries] = await Promise.all([
      students(),
      studentLinks().then(links => Promise.all(links.map(async link => [
        link.studentId, await plansForLink(link, monday, firstMonday),
      ]))),
    ]);
    const byStudent = new Map(summaries);
    return roster.map(student => ({ ...student, plans: byStudent.get(student.id) ?? [] }));
  });
  const identity = sharePending(async () => {
    const { inviteCode, name, introduction = "" } = await prepareCoach(account);
    return { inviteCode, profile: { id: uid, name, introduction }, generationAvailable: true };
  });
  return {
    uid, identity, students, studentPlans,
    plans: track => {
      if (!isTrack(track)) throw new Error("Choose a type of plan.");
      return listPlans(uid, track);
    },
    defaultPlan: track => {
      if (!isTrack(track)) throw new Error("Choose a type of plan.");
      return defaultCoachPlan(track, planCalendar(new Date()).firstMonday);
    },
    studentPlanCounts: async track => studentPlanCounts(await studentPlans(), track),
  };
}

async function coachHome(account, includeMedia) {
  const dashboard = coachDashboard(account);
  const { firstMonday } = planCalendar(new Date());
  const [identity, media, students, diet, exercise, ...defaults] = await Promise.all([
    dashboard.identity(), includeMedia ? coachMedia(account.id, true) : {}, dashboard.studentPlans(),
    ...tracks.map(dashboard.plans), ...tracks.map(dashboard.defaultPlan),
  ]);
  const summary = (entries, track) => {
    const counts = studentPlanCounts(students, track);
    return entries.map(({ id, name, revision }) => ({ id, name, revision, studentCount: counts.get(id) ?? 0 }));
  };
  return { ...identity, profile: { ...identity.profile, ...media }, students, firstMonday,
    defaults: { diet: defaults[0], exercise: defaults[1] },
    savedPlans: { diet: summary(diet, "diet"), exercise: summary(exercise, "exercise") } };
}

async function requireStudent(coachId, uid) {
  if (typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new Error("Student unavailable.");
  const link = await readCoachLink(uid);
  if (!link || link.trainerId !== coachId) throw new Error("Student unavailable.");
  return link;
}

function assigned(versions, link, monday, firstMonday) {
  const draft = versionAt(versions, firstMonday);
  const current = effectiveCoachPlan(versionAt(versions, monday), monday);
  const own = draft?.linkId === link.id && draft.definition;
  const levels = own ? JSON.parse(draft.definition) : null;
  return {
    levels, sourcePlanId: own ? draft.sourcePlanId : null,
    startingLevel: own && draft.week === firstMonday ? draft.startingLevel : null,
    canContinue: current?.linkId === link.id && !(own && draft.week === firstMonday && draft.newPlan),
    planName: own ? draft.planName : null, effectiveWeek: own ? draft.week : null,
    active: current?.linkId === link.id ? {
      name: current.planName, week: current.week, sourcePlanId: current.sourcePlanId,
      levels: current === draft ? undefined : JSON.parse(current.definition),
    } : null,
    revision: draft?.week === firstMonday ? draft.revision : null,
  };
}

async function studentPage(account, uid, params) {
  const link = await requireStudent(account.id, uid);
  const profile = await readAccountProfile(uid);
  if (params.get("view") === "progress") {
    return { ...profile, linkId: link.id, progress: await memberProgress(uid) };
  }
  const { monday, firstMonday, today } = planCalendar(new Date());
  const versions = await memberAssignments(uid);
  const editable = track => assigned(versions.filter(row => row.track === track), link, monday, firstMonday);
  return { username: profile.username, greetingName: profile.greetingName, linkId: link.id, today, firstMonday,
    diet: editable("diet"), exercise: editable("exercise") };
}

async function libraryAction(account, change) {
  const { track, action } = change;
  if (!isTrack(track)) throw new Error("Choose a type of plan.");
  if (action === "adopt-default-plan") return adoptDefaultPlan(account.id, track);
  if (action === "delete-library-plan") {
    if (!validId(change.plan)) throw new Error("Choose a saved plan.");
    await updateSavedPlan(account.id, track, change.plan, change.revision, null);
    return { deleted: true };
  }
  const name = typeof change.name === "string" ? change.name.trim() : "";
  const levels = readTrainerLevels(track, change.levels);
  if (!name || name.length > 100 || !levels || (change.plan !== null && !validId(change.plan))) {
    throw new Error("Enter a plan name and valid levels.");
  }
  if (track === "exercise" && !await ownsWorkoutPhotos(account.id, levels)) throw new Error("One or more exercise photos are unavailable.");
  const id = change.plan ?? crypto.randomUUID();
  const entry = { id, name, levels, revision: crypto.randomUUID() };
  await updateSavedPlan(account.id, track, id, change.revision, entry);
  return entry;
}

async function saveStudentPlan(account, change) {
  const { student, track, week } = change;
  const link = await requireStudent(account.id, student);
  const { monday, firstMonday } = planCalendar(new Date());
  if (!isTrack(track) || week !== firstMonday) throw new Error("The week has changed. Reload the student’s plan.");
  const versions = (await memberAssignments(student)).filter(row => row.track === track);
  const draft = assigned(versions, link, monday, firstMonday);
  if (change.revision !== draft.revision) throw new Error("The student’s plan changed. Reload it before saving.");
  const selected = change.plan !== null && change.plan !== undefined;
  const apply = change.action === "apply-plan";
  const source = selected && validId(change.plan) ? await readSavedPlan(account.id, track, change.plan) : null;
  if ((selected || apply) && !source) throw new Error("Choose one of your saved plans.");
  if (source && !apply && change.sourceRevision !== source.revision) throw new Error("The saved plan changed. Load it again.");
  const levels = apply ? source.levels : readTrainerLevels(track, change.levels);
  if (!levels || (!source && !draft.levels)) throw new Error("Choose a valid plan and levels.");
  if (track === "exercise" && !await ownsWorkoutPhotos(account.id, levels)) throw new Error("One or more exercise photos are unavailable.");
  const startingLevel = apply ? levels[0].id : change.startingLevel || null;
  if (!(startingLevel ? levels.some(level => level.id === startingLevel) : draft.canContinue)) {
    throw new Error("Choose a starting level for the student.");
  }
  const planName = source?.name ?? draft.planName;
  const revision = await assignMemberPlan(student, link, {
    track, week, levels, startingLevel, planName, sourcePlanId: source?.id ?? draft.sourcePlanId,
    newPlan: selected || !draft.canContinue, expectedRevision: change.revision,
  });
  return { firstMonday, revision, planName };
}

export async function trainer(params, change) {
  const account = await requireAccount();
  if (!change) {
    if (!account.trainer) return memberHome(account);
    const requested = params.get("saved-plan") ?? params.get("exercise-template");
    if (requested !== null) {
      const track = params.has("exercise-template") ? "exercise" : params.get("track");
      if (!isTrack(track) || !validId(requested)) throw new Error("Saved plan unavailable.");
      const saved = await readSavedPlan(account.id, track, requested);
      if (!saved) throw new Error("Saved plan unavailable.");
      return saved;
    }
    const student = params.get("student");
    return student ? studentPage(account, student, params) : coachHome(account, params.get("view") !== "overview");
  }
  const { action } = change;
  if (!account.trainer) {
    if (action === "preview") return { profile: await inviteAction(action, change.code) };
    if (action === "link") await inviteAction(action, change.code);
    else if (action === "disconnect") {
      const link = await readCoachLink(account.id);
      if (link) await disconnectCoach(account.id, change.linkId ?? link.id);
    } else throw new Error("Choose a coach action.");
    return memberHome(account);
  }
  if (action === "save-profile-name") {
    const name = typeof change.displayName === "string" ? change.displayName.trim() : "";
    if (!name || name.length > 80) throw new Error("Enter a coach display name of up to 80 characters.");
    return saveCoachIdentity(account.id, name, change.introduction);
  }
  if (action === "disconnect-student") {
    await requireStudent(account.id, change.student);
    await disconnectCoach(change.student, change.linkId, account.id);
    return { unlinked: true };
  }
  if (action === "save-plan" || action === "apply-plan") return saveStudentPlan(account, change);
  if (["adopt-default-plan", "save-library-plan", "delete-library-plan"].includes(action)) {
    return libraryAction(account, change);
  }
  throw new Error("Choose a coach action.");
}

export async function coachLibraries(uid) {
  const entries = await Promise.all(tracks.map(track => listPlans(uid, track)));
  return Object.fromEntries(tracks.map((track, index) => [track, entries[index]]));
}
