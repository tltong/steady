import { coachDetails, readCoachLinkHistory, readCoachProfile } from "../coach_links/coach_links_module.js";
import { coachLibraries } from "../coaches/coaches_module.js";
import { listProfiles, readAccountProfile, requireAccount } from "../account/account_module.js";
import {
  changeDefaultLevels, defaultLevels, exerciseWorkoutsForEditor, memberAssignments, memberProgress, planCalendar,
  readTrainerLevels, requiredStepDays, setMemberLevel,
} from "../programme/programme_module.js?v=custom-workouts-1";
import { removeAccount } from "./infrastructure/admin_repository.js";

async function requireAdmin() {
  const account = await requireAccount();
  if (!account.admin) throw Object.assign(new Error("Admin access is required."), { status: 403 });
  return account;
}

export async function adminAccounts() {
  await requireAdmin();
  return listProfiles();
}

export async function accountAdminRecord(uid) {
  await requireAdmin();
  const profile = await readAccountProfile(uid);
  if (!profile) throw new Error("Account unavailable.");
  if (profile.trainer) {
    const [identity, media, library, profiles] = await Promise.all([
      readCoachProfile(uid), coachDetails(uid, true), coachLibraries(uid), listProfiles(),
    ]);
    const members = await Promise.all(profiles.filter(record => !record.trainer).map(async record => ({
      record, links: (await readCoachLinkHistory(record.id)).filter(link => link.trainerId === uid),
    })));
    return {
      profile, coach: { name: identity?.name ?? profile.displayName, inviteCode: identity?.inviteCode, media, library },
      links: members.flatMap(({ record, links }) => links.map(link => ({ ...link, username: record.username }))),
    };
  }
  const [progress, history, plans] = await Promise.all([
    memberProgress(uid), readCoachLinkHistory(uid), memberAssignments(uid),
  ]);
  const links = await Promise.all(history.map(async link => ({
    ...link, name: (await readCoachProfile(link.trainerId))?.name ?? "Former coach",
  })));
  return { profile, progress, links, plans };
}

export async function changeUserLevel(uid, track, level) {
  await requireAdmin();
  return setMemberLevel(uid, track, level);
}

export async function removeUser(uid, username) {
  const admin = await requireAdmin();
  const profile = await readAccountProfile(uid);
  if (!profile || profile.username !== username || uid === admin.id || username === "tltong2") {
    throw new Error("Enter the exact account username.");
  }
  return removeAccount(admin.id, uid);
}

export async function adminLevels(track, updated) {
  await requireAdmin();
  const { firstMonday: week } = planCalendar(new Date());
  const current = await defaultLevels(track, week);
  const types = Array.isArray(current.levels) && current.levels.length ? current : null;
  if (!types) throw new Error("This programme is unavailable.");
  const revision = JSON.stringify(current);
  if (updated) {
    if (updated.week !== week || updated.revision !== revision) throw new Error("These levels changed. Reopen the editor.");
    if (!Array.isArray(updated.levels) || !updated.levels.length || updated.levels.length > 12) throw new Error("Add valid programme levels.");
    const max = Math.max(...current.ids);
    let newId = max + 1;
    const ids = updated.levels.map(level => current.ids.includes(Number(level.id)) ? Number(level.id) : newId++);
    if (track === "diet") {
      const levels = updated.levels.map(level => level.rules?.map(({ code, text }) => ({ code, text: text.trim() })));
      const rules = levels.flat();
      if (levels.some(level => !Array.isArray(level)) || !levels[0]?.length ||
          rules.some(rule => !rule || !rule.text || rule.text.length > 180) ||
          new Set(rules.map(rule => rule.code)).size !== rules.length) {
        throw new Error("Add at least one diet rule to the first level and check for empty rules.");
      }
      await changeDefaultLevels(track, levels, ids);
    } else {
      const levels = readTrainerLevels(track, updated.levels.map(level => ({ ...level, id: crypto.randomUUID() })), 100);
      if (!levels) throw new Error("Check the exercise goals and workouts.");
      await changeDefaultLevels(track, levels.map(({ id, ...level }) => level), ids);
    }
    return { saved: true };
  }
  const levels = track === "diet" ? current.levels.map((rules, index) => ({
    id: String(current.ids[index]), threshold: 80, rules,
  })) : current.levels.map((goal, index) => ({
    id: String(current.ids[index]), steps: goal.steps, stepDays: requiredStepDays(goal),
    walkMinutes: goal.walkMinutes ?? 0, walkTarget: goal.walkTarget ?? 80, workouts: exerciseWorkoutsForEditor(goal),
  }));
  return { week, revision, levels };
}
