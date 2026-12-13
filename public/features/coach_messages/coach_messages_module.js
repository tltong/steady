import { requireAccount } from "../account/account_module.js";
import { readCoachLink } from "../coach_links/coach_links_module.js";
import { loadMemberPlanSnapshot, planCalendar, programme } from "../programme/programme_module.js?v=dashboard-reads-1";
import { messageFor, withCoachTeamPhoto } from "./domain/message.js?v=morning-coaches-1";
import { claimMorningMessages, readLevelUpMessages, readMessagePage, updateMessage } from "./infrastructure/messages_repository.js?v=dashboard-reads-1";

const kinds = new Set(["welcome", "diet", "exercise"]);
const coachRoles = ["diet", "exercise"];
const morningKey = role => `welcome:${role}`;
const milestone = /^level-up:(diet|exercise):[a-zA-Z0-9_-]{1,80}:[1-4]$/;
const photoPrefixes = {
  oppa: { diet: "steady-diet-coach", exercise: "steady-coach" },
  noona: { diet: "noona-diet", exercise: "noona-exercise" },
};

function claimMessage(uid, day, key, message) {
  return updateMessage(uid, day, key, prior => prior ? null : { day, key, message, receivedAt: Date.now(), acknowledgedAt: null });
}

async function levelUps(account) {
  const { id, coachTeam: team, greetingName } = account;
  const snapshot = await loadMemberPlanSnapshot(id);
  await Promise.all(coachRoles.map(async role => {
    const plan = await snapshot.read(role);
    const level = plan.clearedLevel;
    if (!level || level > 4 || !plan.revision || plan.trainer) return;
    const key = `level-up:${role}:${plan.revision}:${level}`;
    await claimMessage(id, plan.week, key, {
      kind: "level-up", role, level, team, greetingName,
      photo: `/assets/${photoPrefixes[team][role]}-cleared-${level}.webp`,
      quote: plan.level > level ? `Welcome to Level ${plan.level}.` : "Keep those habits going this week.",
    });
  }));
  return (await readLevelUpMessages(id)).filter(row => milestone.test(row.key) && row.message && !row.acknowledgedAt)
    .sort((a, b) => a.day.localeCompare(b.day) || a.key.localeCompare(b.key))
    .map(({ day, key, message }) => ({ day, key, moment: message }));
}

async function dailyTarget(track, day) {
  const plan = await programme(track);
  const record = plan.days?.find(entry => entry.date === day);
  if (track === "diet") return plan.rules?.length && record?.checkedRules.length === plan.rules.length;
  return (plan.customExercise ?? plan.goal)?.steps && record?.steps;
}

export async function coachMessages(method, params, input = {}) {
  const account = await requireAccount();
  const uid = account.id;
  if (account.trainer || account.onboarding || await readCoachLink(uid)) {
    if (method === "POST") return { moment: null };
    throw new Error("Coach messages are available with the Oppa and Noona teams.");
  }
  if (method === "GET") {
    const before = params.get("before");
    if (before && !/^\d{4}-\d{2}-\d{2}$/.test(before)) throw new Error("Choose a valid message date.");
    const { messages, older } = await readMessagePage(uid, before);
    return {
      messages: messages.map(row => ({ ...row, message: withCoachTeamPhoto(row.message, row.day, uid) })),
      older,
    };
  }
  if (method === "POST") {
    const { kind } = input;
    if (!kinds.has(kind)) throw new Error("Choose a coach message.");
    const { today } = planCalendar(new Date());
    const makeMoment = role => ({ ...messageFor(account.coachTeam, role, kind, today, uid), greetingName: account.greetingName });
    if (kind === "welcome") {
      const milestones = await levelUps(account);
      const mornings = await claimMorningMessages(uid, today, coachRoles.map(role => ({
        day: today, key: morningKey(role), moment: makeMoment(role),
      })));
      const requestedRole = input.role === "exercise" ? "exercise" : "diet";
      const moment = mornings.find(entry => entry.moment.role === requestedRole)?.moment ?? null;
      return { moment, day: today, mornings, milestones };
    }
    if (!await dailyTarget(kind, today)) return { moment: null };
    const moment = makeMoment(kind);
    const saved = await claimMessage(uid, today, kind, moment);
    return { moment: saved ? moment : null, day: today };
  }
  const { day, kind, key = kind } = input;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !(kinds.has(key) || coachRoles.some(role => key === morningKey(role)) || milestone.test(key))) {
    throw new Error("Choose a coach message.");
  }
  await updateMessage(uid, day, key, prior => prior ? {
    ...prior, ...(method === "DELETE" ? { message: null, receivedAt: null } : { acknowledgedAt: Date.now() }),
  } : null);
  return method === "DELETE" ? { deleted: true } : { acknowledged: true };
}

export function loadCoachMessagesUI() {
  return import("./components/coach_moments.js?v=direct-messages-1");
}

export function loadDirectMessagesUI() {
  return import("./components/direct_messages.js?v=direct-messages-2");
}
