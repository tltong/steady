import { openAccountPage } from "/features/account/account_module.js";
import { planEditor } from "/utils/ui/plan_editor/plan_editor.js?v=optional-workout-photos-1";
import { feedback } from "/utils/ui/controls/controls.js";
import { openCoachMedia, changeCoachMedia } from "/features/coach_media/coach_media_module.js";
import { weeklyProgress } from "/utils/ui/progress/progress.js?v=custom-workouts-1";
import { accountAdminRecord, adminAccounts, adminLevels, changeUserLevel, removeUser } from "../../admin_module.js?v=custom-workouts-1";

const content = document.querySelector("#trainer-content");
const heading = document.querySelector("h1");
const notice = document.querySelector("#trainer-status");
const error = document.querySelector("#trainer-error");
const editorFeedback = feedback(notice, error);
const malaysiaDateFormat = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeZone: "Asia/Kuala_Lumpur" });

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function link(label, href) {
  return Object.assign(element("a", label, "account-button"), { href });
}

function panel(title) {
  const section = element("section", "", "diet-panel");
  if (title) section.append(element("h2", title));
  return section;
}

function alert(message) {
  error.hidden = !message;
  error.textContent = message;
}

function status(message) {
  notice.hidden = !message;
  notice.textContent = message;
}

async function showLevels(track) {
  heading.textContent = "Default plan";
  const navigation = element("nav", "", "plan-tabs");
  navigation.setAttribute("aria-label", "Default plan");
  for (const [type, label] of [["diet", "Diet plan"], ["exercise", "Exercise plan"]]) {
    const tab = Object.assign(element("a", label), { href: `/admin/levels?type=${type}` });
    if (type === track) tab.setAttribute("aria-current", "page");
    navigation.append(tab);
  }
  const { week, revision, levels } = await adminLevels(track);
  const editor = planEditor(track, levels, {
    ...editorFeedback,
    openPhoto: id => openCoachMedia("oppa", `workout-${id}`),
    uploadPhoto: file => changeCoachMedia("oppa", "workout", "POST", file),
    fixedLevels: new Set(levels.map(level => level.id)),
    fixedDietTarget: true,
    maxWorkoutSessions: 100,
    saveLabel: `Save default ${track} plan`,
    save: async values => {
      await adminLevels(track, { week, revision, levels: values });
      await showLevels(track);
      status("Default plan saved.");
    },
  });
  content.replaceChildren(link("Back to Admin", "/admin"), navigation,
    element("p", `Changes take effect on ${malaysiaDateFormat.format(new Date(`${week}T00:00:00+08:00`))}.`), editor.form);
}

function levelForm(uid, track, week) {
  const form = element("form", "", "trainer-row-actions");
  const label = element("label", `${track === "diet" ? "Diet" : "Exercise"} level `);
  const select = document.createElement("select");
  label.append(select);
  const button = Object.assign(element("button", "Save next week’s level", "account-button"), { type: "submit" });
  button.disabled = true;
  void adminLevels(track).then(({ levels }) => {
    for (const [index, level] of levels.entries()) select.add(new Option(`Level ${index + 1}`, level.id));
    const current = week?.[track];
    if (current) select.selectedIndex = Math.min(current - 1, levels.length - 1);
    button.disabled = false;
  }, fault => alert(fault.message));
  form.addEventListener("submit", async event => {
    event.preventDefault();
    button.disabled = true;
    alert("");
    try {
      await changeUserLevel(uid, track, Number(select.value));
      status("Level saved for next Monday.");
    } catch (fault) {
      alert(fault.message);
    } finally {
      button.disabled = false;
    }
  });
  form.append(label, button);
  return form;
}

function removalForm(uid, username) {
  const card = panel("Remove account");
  const form = document.createElement("form");
  const label = element("label", `Type ${username} to confirm`, "trainer-field");
  const input = Object.assign(document.createElement("input"), { required: true, autocomplete: "off" });
  const button = Object.assign(element("button", "Remove account", "button"), { type: "submit" });
  label.append(input);
  form.append(label, button);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (input.value !== username || !window.confirm(`Permanently remove ${username} and their Steady records?`)) return;
    button.disabled = true;
    alert("");
    try {
      await removeUser(uid, input.value);
      location.replace("/admin?status=removed");
    } catch (fault) {
      alert(fault.message);
      button.disabled = false;
    }
  });
  card.append(form);
  return card;
}

function linkHistory(links, coachView) {
  const section = panel(coachView ? "Student links" : "Coach history");
  if (!links.length) {
    section.append(element("p", coachView ? "No students have linked to this coach." : "No coach links yet."));
    return section;
  }
  const rows = element("ul", "", "trainer-student-list");
  for (const item of links.toSorted((a, b) => b.startedAt - a.startedAt)) {
    const entry = element("li");
    entry.append(link(coachView ? item.username : item.name, `/admin?user=${coachView ? item.studentId : item.trainerId}`));
    entry.append(element("small", `${malaysiaDateFormat.format(item.startedAt)} · ${item.endedAt ? malaysiaDateFormat.format(item.endedAt) : "Active"}`));
    rows.append(entry);
  }
  section.append(rows);
  return section;
}

function showCoachRecord(coach) {
  const card = panel("Coach profile");
  if (coach.inviteCode) card.append(element("p", "Invite code " + coach.inviteCode));
  const files = [
    ["Main profile photo", coach.media?.photos[0]], ["CV", coach.media?.cv], ["Reference photo", coach.media?.reference],
    ...Object.values(coach.media?.poses ?? {}).map(pose => [pose.name, pose.url]),
  ].filter(([, url]) => url);
  for (const [title, url] of files) card.append(link(title, url));
  if (!files.length) card.append(element("p", "No profile files uploaded."));
  content.append(card);
  for (const [track, plans] of Object.entries(coach.library)) {
    const section = panel(track === "diet" ? "Diet plans" : "Exercise plans");
    for (const plan of plans) {
      const details = element("details");
      details.append(element("summary", plan.name));
      for (const [index, level] of plan.levels.entries()) {
        details.append(element("h3", `Level ${index + 1}`));
        const list = element("ul");
        const entries = track === "diet" ? level.rules.map(rule => rule.text)
          : [level.steps ? `${level.steps} steps` : null, ...level.workouts.map(workout => workout.name)].filter(Boolean);
        list.append(...entries.map(entry => element("li", entry)));
        details.append(list);
      }
      section.append(details);
    }
    if (!plans.length) section.append(element("p", "No saved plans."));
    content.append(section);
  }
}

async function showUser(uid, week) {
  const { profile, progress, coach, links, plans } = await accountAdminRecord(uid);
  heading.textContent = coach?.name || profile.greetingName || profile.displayName || profile.username;
  content.append(link("Back to Admin", "/admin"), element("p", `@${profile.username}`));
  content.append(linkHistory(links, Boolean(coach)));
  if (coach) showCoachRecord(coach);
  if (plans?.some(plan => plan.definition)) {
    const assigned = panel("Assigned coach plans");
    const entries = element("ul");
    for (const { track, week, planName } of plans.filter(plan => plan.definition).toSorted((a, b) => b.week.localeCompare(a.week))) {
      entries.append(element("li", `${planName || "Coach plan"} · ${track} · ${week}`));
    }
    assigned.append(entries);
    content.append(assigned);
  }
  if (progress) {
    const review = panel("Programme levels");
    for (const track of ["diet", "exercise"]) review.append(levelForm(uid, track, progress.weeks.at(-1)));
    const timeline = element("div");
    content.append(review, timeline);
    weeklyProgress(timeline, week, { workoutCategoryInName: true })(progress);
  }
  if (profile.username !== "tltong2") content.append(removalForm(uid, profile.username));
}

async function showDirectory(view, after) {
  const all = await adminAccounts();
  const coaches = view === "trainers";
  const records = all.filter(profile => profile.trainer === coaches && (!after || profile.username > after));
  const navigation = element("nav", "", "trainer-row-actions");
  navigation.setAttribute("aria-label", "Admin");
  navigation.append(link("Members", "/admin"), link("Coaches", "/admin?view=trainers"),
    link("Default plan", "/admin/levels"));
  const card = panel(coaches ? "Coaches" : "Members");
  const list = element("ul", "", "trainer-student-list");
  for (const account of records.slice(0, 40)) {
    const item = element("li");
    item.append(link(account.username, `/admin?user=${encodeURIComponent(account.id)}`));
    list.append(item);
  }
  card.append(records.length ? list : element("p", coaches ? "No coach accounts yet." : "No member accounts yet."));
  if (records.length > 40) card.append(link("Next page", `/admin?view=${coaches ? "trainers" : "users"}&after=${encodeURIComponent(records[39].username)}`));
  content.append(navigation, card);
}

try {
  if (await openAccountPage("admin")) {
    const params = new URLSearchParams(location.search);
    if (location.pathname === "/admin/levels") await showLevels(params.get("type") === "exercise" ? "exercise" : "diet");
    else if (params.has("user")) await showUser(params.get("user"), params.get("week"));
    else await showDirectory(params.get("view"), params.get("after"));
    if (params.get("status") === "removed") status("Account removed.");
  }
} catch (fault) {
  alert(fault.message || "Couldn’t open Admin. Please try again.");
}
