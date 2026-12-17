import { openCoachMedia } from "/features/coach_media/coach_media_module.js";
import { readCoachLink } from "/features/coach_links/coach_links_module.js";
import { requestSteady } from "/utils/steady_request.js?v=pre-plan-review-1";
import { studentPane } from "../../components/member_tools.js?v=coach-reviews-1";
import { calorieHistorySection, progressPane, workoutCategories, workoutDetails } from "/utils/ui/progress/progress.js?v=combined-calorie-reviews-1";
import { dietReviewHistory } from "./diet_review_history.js";
import { calorieReviewWizard, readCalorieReviews } from "/features/calorie_review/calorie_review_module.js?v=pre-plan-review-1";
import { adjacentMonth, renderMondayCalendar } from "/utils/ui/monday_calendar/monday_calendar.js";
import { loadMemberPlanSnapshot, noonaCoaches, planCalendar } from "/features/programme/programme_module.js?v=monday-start-1";
import { renderCoachPhoto } from "/utils/ui/coach_photo/coach_photo.js";
import { loadCoachMessagesUI, loadDirectMessagesUI } from "/features/coach_messages/coach_messages_module.js?v=direct-messages-2";

const { coachHistoryPane, requestCoachMoment, startCoachMoments } = await loadCoachMessagesUI();
const isAdmin = document.body.dataset.admin === "true";

const main = document.querySelector("#main");
const heading = document.querySelector("#dashboard-heading");
const tabs = [...main.querySelectorAll("nav [data-dashboard-pane]")];
const programme = document.querySelector("#dashboard-programme");
const programmeStage = document.querySelector("#programme-stage");
const paneLoading = document.querySelector("#dashboard-loading");
const planLoading = document.querySelector("#diet-loading");
const otherPanes = Object.fromEntries(["gourmet", "coaches", "weight", "progress", "messages"].map(name =>
  [name, document.querySelector("#dashboard-" + name)]));
const dashboardReuseMs = 30_000;
const openCoaches = studentPane(otherPanes.coaches, "coaches", { updateCoachTeam, updateCoachLink });
const { show: showCalorieReview, openReport, hasPendingSaves, setCoachLinked } = calorieReviewWizard({
  isAdmin,
  openProgress: () => navigateDashboard(new URL("/dashboard?plan=progress", location.href)),
  openDiet: () => navigateDashboard(new URL("/dashboard", location.href)),
  onReviewChange: () => progressView.invalidate(),
  onSavingChange: updateControls,
});
const dietCalorieReviews = document.querySelector("#diet-calorie-reviews");
const pastDietReviews = dietReviewHistory(document.querySelector("#diet-review-history"), {
  currentWeek: () => planCalendar(new Date()).monday,
  listReviews: () => readCalorieReviews(memberId),
  renderReviews: reviews => calorieHistorySection(reviews, openReport, undefined, {
    title: "Past reviews", byWeek: true, embedded: true,
  }),
});
const progressView = progressPane(otherPanes.progress, openReport, { reuseMs: dashboardReuseMs, canReuse: () => coachLinked === false });
const openWeight = studentPane(otherPanes.weight, "weight", { onWeightSaved: progressView.invalidate });
const standardMessages = otherPanes.messages.querySelector("#steady-team-message-history");
const openStandardMessages = coachHistoryPane(standardMessages);
const directMessagesTarget = otherPanes.messages.querySelector("#trainer-message-inbox");
let directMessages;
function openMessages() {
  void (directMessages ??= loadDirectMessagesUI().then(({ studentInbox }) => studentInbox(directMessagesTarget)))
    .then(load => load()).catch(() => {
      directMessages = undefined;
      directMessagesTarget.textContent = "Couldn’t open trainer messages. Try again.";
    });
  standardMessages.hidden = coachLinked !== false;
  if (coachLinked === false) openStandardMessages();
}
const messagesTab = tabs.find(tab => tab.dataset.dashboardPane === "messages");
let coachLinked;
let memberId;
let linkRequest;
const startForm = document.querySelector("#diet-start-form");
const startPlan = document.querySelector("#diet-start-plan");
const calendarDays = document.querySelector("#diet-calendar-days");
const calendarPrevious = document.querySelector("#diet-calendar-previous");
const calendarNext = document.querySelector("#diet-calendar-next");
const calendarTitle = document.querySelector("#diet-calendar-month");
const calendarSelection = document.querySelector("#diet-calendar-selection");
const scheduled = document.querySelector("#diet-scheduled");
const active = document.querySelector("#diet-active");
const poster = document.querySelector("#diet-poster");
const exerciseTitles = [
  "Find your footing.",
  "Build your rhythm.",
  "Keep showing up.",
  "Stay in motion.",
];
const posterTitles = [
  "Build your rhythm.",
  "Make the good habits stick.",
  "Small choices add up.",
  "Keep your momentum.",
];
const daysList = document.querySelector("#diet-days");
const checkWeek = document.querySelector("#diet-check-week");
const uncheckWeek = document.querySelector("#diet-uncheck-week");
const counts = document.querySelector("#exercise-counts");
const countButtons = [...counts.querySelectorAll("button")];
const workoutTypes = document.querySelector("#exercise-workout-type");
const workoutGuide = document.querySelector("#exercise-guide");
const workoutGuideHome = workoutGuide.parentElement;
const assignedWorkouts = document.querySelector("#assigned-workouts");
const assignedList = document.querySelector("#assigned-workout-list");
const stepProgress = document.querySelector("#exercise-step-progress");
const reset = document.querySelector("#diet-reset");
const resetDialog = document.querySelector("#diet-reset-dialog");
const resetCancel = document.querySelector("#diet-reset-cancel");
const resetConfirm = document.querySelector("#diet-reset-confirm");
const resetError = document.querySelector("#diet-reset-error");
const signOut = document.querySelector("#diet-sign-out");
const dashboardError = document.querySelector("#dashboard-error");
const errorMessage = document.querySelector("#diet-error");
const retry = document.querySelector("#diet-retry");
const saved = document.querySelector("#diet-saved");
const checkInPending = document.querySelector("#check-in-pending");
const checkInSaving = document.querySelector("#check-in-saving");
const checkInError = document.querySelector("#check-in-save-error");
const retryCheckIns = document.querySelector("#retry-check-ins");
const coach = document.querySelector("#steady-coach");
let coachPortrait = coach.querySelector("img");
const coachLine = document.querySelector("#steady-coach-line");
const coachDetail = document.querySelector("#steady-coach-detail");
const exerciseCoach = {
  title: "Your exercise coach",
  photoPrefix: "steady-coach",
  scheduled: ["Your first session is coming up.", "You can start logging activity on your start date."],
  poses: {
    ready: ["Your exercise coach waves hello", "Let’s get moving.", "Log your first activity when you’re ready."],
    building: ["Your exercise coach gives a thumbs-up", "You’re building momentum.", "Keep checking off the goals you meet."],
    "on-track": ["Your exercise coach nods with his arms crossed", "You’re on pace.", "Keep logging your daily goals and working toward your weekly sessions."],
    ahead: ["Your exercise coach grins and checks his sports watch", "You’ve got a head start!", "You’re ahead of your weekly pace. Keep checking off the goals you meet."],
    behind: ["Your exercise coach leans in with a reassuring smile", "You’re a little behind.", "Log any goals you’ve already met, then focus on your next activity."],
    regroup: ["Your exercise coach places his hand over his heart", "Ease back into it.", "Pick one activity to log today."],
    celebrate: ["Your exercise coach raises his fist in celebration", "That’s a strong week!", "You checked off every exercise goal for the week."],
  },
};
const dietCoach = {
  title: "Your diet coach",
  photoPrefix: "steady-diet-coach",
  scheduled: ["Your first week is set.", "We’ll take it one meal at a time."],
  poses: {
    ready: ["Your diet coach presents a bowl of vegetables and grains", "Start with your next meal.", "Check off each rule as you follow it."],
    building: ["Your diet coach points to a checklist", "Those choices are adding up.", "Keep checking in, one rule at a time."],
    "on-track": ["Your diet coach gives an approving nod at the kitchen counter", "You’re right on pace.", "Your check-ins are on track for this point in the week."],
    ahead: ["Your diet coach smiles brightly with an open palm", "You’re ahead of pace!", "You’ve logged more check-ins than you need by now. Keep it up."],
    behind: ["Your diet coach reaches out with a reassuring smile", "You’re a little behind.", "Check off any rules you followed, then take it one meal at a time."],
    regroup: ["Your diet coach holds a warm mug in both hands", "Your next meal is a fresh start.", "Pick one rule to focus on today."],
    celebrate: ["Your diet coach applauds", "Look what you stuck with.", "You met your 80% diet target this week."],
  },
};
const dayName = new Intl.DateTimeFormat("en-MY", { weekday: "long", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("en-MY", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const formatDate = (date, formatter) => formatter.format(new Date(`${date}T00:00:00Z`));

let state;
let selectedMonday;
let visibleMonth;
let busy = false;
let signingOut = false;
let resetRevision;
let refreshTimer;
let currentPane;
let exercise = false;
let coachTeam = document.body.dataset.coachTeam === "noona" ? "noona" : "oppa";
let coachProfile = selectedCoach();
let renderedCoach;
let teamRead = 0;
let programmeRequested = false;
let reusablePlan;
const checkInDrafts = new Map();
const savingCheckIns = new Map();
const checkInErrors = new Map();

function isProgrammePane() {
  return currentPane === "diet" || currentPane === "exercise";
}

function selectedCoach() {
  if (coachTeam === "noona") return exercise ? noonaCoaches.exercise : noonaCoaches.diet;
  return exercise ? exerciseCoach : dietCoach;
}

function updateCoachTeam(team) {
  if (team !== "oppa" && team !== "noona") return;
  teamRead += 1;
  if (team === coachTeam) return;
  coachTeam = team;
  progressView.invalidate();
  document.body.dataset.coachTeam = team;
  coachProfile = selectedCoach();
  if (state && renderedCoach && !coach.hidden) showCoach(...renderedCoach);
  updateGourmetPhotos();
}

function updateCoachLink(linked, refresh = true) {
  if (typeof linked !== "boolean") return;
  const first = coachLinked === undefined;
  const changed = !first && coachLinked !== linked;
  coachLinked = linked;
  setCoachLinked(linked);
  standardMessages.hidden = linked;
  if (changed) {
    reusablePlan = undefined;
    progressView.invalidate();
  }
  if ((first || changed) && currentPane === "messages") openMessages();
  else if (changed && refresh && isProgrammePane()) refreshPlan();
}

function confirmCoachLink() {
  if (coachLinked !== undefined || linkRequest) return;
  linkRequest = readCoachLink(memberId).then(link => {
    if (coachLinked === undefined) updateCoachLink(Boolean(link));
  }).catch(() => {
    // The history request has its own access check and can show an error.
    if (coachLinked === undefined && currentPane === "messages") openMessages();
  }).finally(() => { linkRequest = undefined; });
}

async function syncCoachTeam() {
  if (currentPane === "coaches") return openCoaches();
  const read = ++teamRead;
  try {
    const response = await requestSteady("/api/account");
    if (!response.ok) return;
    const { coachTeam: team, coachLinked: linked } = await response.json();
    if (read === teamRead) {
      updateCoachTeam(team);
      updateCoachLink(linked);
    }
  } catch {
    // Keep the last confirmed team while the connection is unavailable.
  }
}

function updateGourmetPhotos(gourmet = otherPanes.gourmet) {
  const noona = coachTeam === "noona";
  for (const photo of gourmet.querySelectorAll("[data-noona-src]")) {
    photo.dataset.oppaAlt ??= photo.alt;
    const src = noona ? photo.dataset.noonaSrc : photo.dataset.oppaSrc;
    renderCoachPhoto(photo, src, noona ? photo.dataset.noonaAlt : photo.dataset.oppaAlt);
  }
}

function openProgramme(signedInAccount) {
  if (!isProgrammePane()) return;
  if (busy) {
    programmeRequested = true;
    paneLoading.hidden = false;
    return;
  }
  programmeRequested = false;
  const nextExercise = currentPane === "exercise";
  if (exercise !== nextExercise) {
    exercise = nextExercise;
    coachProfile = selectedCoach();
    state = undefined;
    for (const element of [programmeStage, coach, startForm, scheduled, active, reset, assignedWorkouts, stepProgress,
      document.querySelector("#diet-weekly-progress"), document.querySelector("#exercise-day-labels")]) {
      element.hidden = true;
    }
    poster.classList.toggle("exercise-poster", exercise);
    document.querySelector("#diet-week-actions").hidden = exercise;
    daysList.classList.toggle("exercise-days", exercise);
  }
  coach.dataset.coach = exercise ? "exercise" : "diet";
  paneLoading.hidden = true;
  programme.hidden = false;
  return refreshPlan(true, signedInAccount);
}

function showDietReviews(visible) {
  dietCalorieReviews.hidden = !visible;
  pastDietReviews.show(visible);
}

function openDashboard(url, focus = false, signedInAccount) {
  const previousPane = currentPane;
  let requested = url.searchParams.get("plan");
  if (requested === "trainer") requested = "coaches";
  currentPane = requested === "exercise" || Object.hasOwn(otherPanes, requested) ? requested : "diet";
  if (currentPane !== previousPane) void flushCheckIns(previousPane);
  updateCheckInFeedback();
  const paneTitle = { diet: "Diet plan", exercise: "Exercise plan",
    gourmet: "Gourmet", coaches: "Coaches", weight: "Weight", progress: "Progress", messages: "Coach Messages" }[currentPane];
  heading.textContent = paneTitle;
  document.title = paneTitle + " · Steady";
  main.classList.toggle("gourmet-dashboard", currentPane === "gourmet");
  main.classList.toggle("progress-dashboard", currentPane === "progress");
  for (const tab of tabs) {
    if (tab.dataset.dashboardPane === currentPane) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  for (const [name, pane] of Object.entries(otherPanes)) pane.hidden = name !== currentPane;
  programme.hidden = true;
  showCalorieReview(false);
  showDietReviews(false);
  paneLoading.hidden = true;
  clearTimeout(refreshTimer);
  let ready;
  if (isProgrammePane()) {
    ready = openProgramme(signedInAccount);
    if (currentPane === "diet") showDietReviews(true);
  } else {
    programmeRequested = false;
    if (currentPane === "gourmet") {
      const recipe = document.querySelector("#gourmet-content");
      if (recipe) {
        updateGourmetPhotos(recipe.content);
        recipe.replaceWith(recipe.content);
      }
    }
    if (currentPane === "coaches") openCoaches();
    if (currentPane === "weight") openWeight(url.searchParams.get("entry") === "start");
    if (currentPane === "progress") progressView.load();
    if (currentPane === "messages") {
      openMessages();
      if (coachLinked === undefined) confirmCoachLink();
    }
  }
  if (focus) heading.focus({ preventScroll: true });
  return ready;
}

function navigateDashboard(url, replace = false) {
  window.history[replace ? "replaceState" : "pushState"](null, "", url);
  openDashboard(url, true);
  window.scrollTo(0, 0);
}

function showPlanError(message = "") {
  const target = resetDialog.open ? resetError : errorMessage;
  target.textContent = message;
  target.hidden = !message;
}

function updateControls() {
  const trackingBusy = busy || signingOut;
  startPlan.disabled = busy || !selectedMonday;
  calendarPrevious.disabled = busy || state?.state !== "choose" || visibleMonth <= state.firstMonday.slice(0, 7);
  calendarNext.disabled = busy || state?.state !== "choose" || visibleMonth === "9999-12";
  calendarDays.querySelectorAll("[data-date]").forEach(button => { button.disabled = busy; });
  signOut.disabled = busy || signingOut || savingCheckIns.size > 0 || hasPendingSaves();
  reset.disabled = busy || savingCheckIns.size > 0;
  resetCancel.disabled = busy;
  resetConfirm.disabled = busy || savingCheckIns.size > 0;
  const inputs = Array.from(daysList.querySelectorAll("input"));
  inputs.forEach(input => { input.disabled = trackingBusy || input.dataset.editable !== "true"; });
  checkWeek.disabled = trackingBusy || inputs.every(input => input.disabled || input.checked);
  uncheckWeek.disabled = trackingBusy || !inputs.some(input => !input.disabled && input.checked);
  assignedList.querySelectorAll("input, select").forEach(control => { control.disabled = trackingBusy; });
  countButtons.forEach(button => {
    const count = state?.counts?.[button.dataset.metric] ?? 0;
    button.disabled = trackingBusy || (button.dataset.delta === "-1" ? count === 0 : count >= 10000);
  });
}

function selectMonday(date) {
  selectedMonday = date;
  calendarSelection.textContent = formatDate(date, fullDate);
  calendarDays.querySelectorAll("[data-date]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.date === date));
  });
}

function renderStartCalendar() {
  renderMondayCalendar({
    month: visibleMonth, first: state.firstMonday, selected: selectedMonday,
    title: calendarTitle, days: calendarDays, busy,
  });
}

function shiftCalendarMonth(offset) {
  visibleMonth = adjacentMonth(visibleMonth, offset);
  renderStartCalendar();
  updateControls();
}

function dayRow(day) {
  const row = document.createElement("label");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.value = day.date;
  input.checked = day.checked;
  input.dataset.editable = String(day.editable);

  const name = document.createElement("span");
  name.textContent = formatDate(day.date, dayName);
  const date = document.createElement("time");
  date.dateTime = day.date;
  date.textContent = formatDate(day.date, shortDate);
  row.append(input, name, date);
  return row;
}

function dietRuleDayRow(day, rules, open) {
  const row = document.createElement("details");
  row.className = "diet-rule-day";
  row.dataset.logDate = day.date;
  row.open = open;
  const title = document.createElement("summary");
  const name = formatDate(day.date, dayName);
  const date = document.createElement("time");
  date.dateTime = day.date;
  date.textContent = formatDate(day.date, shortDate);
  const status = document.createElement("span");
  status.className = "diet-rule-status";
  const codes = new Set(day.checkedRules);
  status.textContent = day.editable ? ruleCount(rules, codes) : "Upcoming";
  title.append(name, " ", date, status);
  row.append(title);

  for (const rule of rules) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = day.date;
    input.checked = codes.has(rule.code);
    input.dataset.editable = String(day.editable);
    input.dataset.rule = rule.code;
    input.setAttribute("aria-label", name + " — " + rule.text);
    label.append(input, rule.text);
    row.append(label);
  }
  return row;
}

function ruleCount(rules, checkedRules) {
  return rules.filter(rule => checkedRules.has(rule.code)).length + " / " + rules.length + " followed";
}

function updateDietRuleDay(date, checkedRules) {
  const row = daysList.querySelector(`[data-log-date="${date}"]`);
  if (!row) return;
  const codes = new Set(checkedRules);
  row.querySelectorAll("input").forEach(input => { input.checked = codes.has(input.dataset.rule); });
  row.querySelector(".diet-rule-status").textContent = ruleCount(state.rules, codes);
}

function showCoach(pose, message) {
  renderedCoach = [pose, message];
  const [alt, defaultLine, defaultDetail] = coachProfile.poses[pose];
  const trainer = state?.coachProfile;
  const usingTrainer = Boolean(trainer || state?.trainer);
  const trainerName = trainer?.name ?? "Your coach";
  const [line, detail] = (message === "scheduled" ? coachProfile.scheduled : message) ??
    (pose === "celebrate" && !exercise && state?.trainer
    ? [defaultLine, `You reached your ${state.target}% diet target this week.`]
    : [defaultLine, defaultDetail]);
  const photo = usingTrainer ? trainer?.poses[pose]?.url || trainer?.mainPhoto
    : `/assets/${coachProfile.photoPrefix}-${pose}.webp`;
  coach.dataset.pose = pose;
  coach.classList.toggle("coach-message-only", !photo);
  document.querySelector("#steady-coach-title").textContent = usingTrainer ? trainerName : coachProfile.title;
  coachPortrait = renderCoachPhoto(coachPortrait, photo, usingTrainer ? trainerName : alt);
  if (coachLine.textContent !== line) coachLine.textContent = line;
  if (coachDetail.textContent !== detail) coachDetail.textContent = detail;
  coach.hidden = false;
}

function showProgressCoach({ elapsedDays, hasProgress, reachedTarget, behind, ahead }) {
  const pace = document.querySelector("#steady-coach-pace");
  const status = reachedTarget ? "Weekly target met" : behind ? "Behind pace" : ahead ? "Ahead of pace" : "On track";
  if (pace.textContent !== status) pace.textContent = status;
  pace.hidden = false;
  if (reachedTarget) return showCoach("celebrate");
  if (behind && !hasProgress && elapsedDays >= 2) return showCoach("regroup");
  if (behind) return showCoach("behind");
  if (ahead) return showCoach("ahead");
  if (elapsedDays < 2 && hasProgress) return showCoach("building");
  if (elapsedDays === 0) return showCoach("ready");
  showCoach("on-track");
}

function updateExerciseCoach(plan) {
  const { days, customExercise, goal, counts } = plan;
  const editable = days.filter(day => day.editable);
  const elapsedDays = Math.max(0, editable.length - 1);
  const paceDue = total => Math.floor(total * elapsedDays / days.length);
  const aheadOfToday = (completed, total) => completed * days.length > total * editable.length;
  const checks = metric => editable.filter(day => day[metric]).length;
  const target = (customExercise ?? goal).stepDays ?? 7;
  const completed = checks("steps");
  stepProgress.hidden = !(customExercise ?? goal).steps;
  if (!stepProgress.hidden) {
    const progress = `${completed} ${completed === 1 ? "day" : "days"} met · Weekly target: ${target} ${target === 1 ? "day" : "days"}`;
    if (stepProgress.textContent !== progress) stepProgress.textContent = progress;
  }
  if (plan.customExercise) {
    const { workouts, stepDays, walkDays } = customExercise;
    const daily = [[stepDays, "steps"], [walkDays, "walks"]].filter(([goal]) => goal);
    if (!workouts.length && !daily.length) {
      document.querySelector("#steady-coach-pace").hidden = true;
      showCoach("ready", ["Your exercise goals are being set up.", ""]);
      return;
    }
    const reachedTarget = workouts.every(item => item.sessions.length >= item.times) &&
      daily.every(([goal, metric]) => checks(metric) >= goal);
    const hasProgress = workouts.some(item => item.sessions.length) || daily.some(([, metric]) => checks(metric));
    const behind = workouts.some(item => item.sessions.length < paceDue(item.times)) ||
      daily.some(([goal, metric]) => checks(metric) < paceDue(goal));
    const ahead = workouts.some(item => aheadOfToday(item.sessions.length, item.times)) ||
      daily.some(([goal, metric]) => aheadOfToday(checks(metric), goal));
    showProgressCoach({ elapsedDays, hasProgress, reachedTarget, behind, ahead });
    return;
  }
  // Only finished days count toward missed daily commitments.
  const pastDays = editable.slice(0, -1);
  const hasProgress = counts.workouts > 0 || completed > 0 || Boolean(goal.walkMinutes && checks("walks"));
  const reachedTarget = counts.workouts >= goal.workouts && completed >= target &&
    (!goal.walkMinutes || checks("walks") === days.length);
  const behind = pastDays.filter(day => day.steps).length < paceDue(target) ||
    Boolean(goal.walkMinutes && pastDays.some(day => !day.walks)) || counts.workouts < paceDue(goal.workouts);
  const ahead = aheadOfToday(counts.workouts, goal.workouts) || aheadOfToday(completed, target);
  showProgressCoach({ elapsedDays, hasProgress, reachedTarget, behind, ahead });
}

function updateDietWeeklyProgress(plan) {
  const { total, required } = plan.weeklyProgress;
  const checkIns = [...daysList.querySelectorAll('input[data-editable="true"]:checked')];
  const completed = checkIns.length;
  const editableDays = plan.days.filter(day => day.editable).length;
  const elapsedDays = Math.max(0, editableDays - 1);
  const checkInsDue = Math.ceil(required * elapsedDays / plan.days.length);
  const checkInsDueToday = required * editableDays / plan.days.length;
  showProgressCoach({
    elapsedDays, hasProgress: completed > 0, reachedTarget: completed >= required,
    behind: completed < checkInsDue, ahead: completed > checkInsDueToday,
  });
  const percentage = Math.floor(completed * 100 / total);
  const left = Math.max(0, required - completed);
  const card = document.querySelector("#diet-weekly-progress");
  card.hidden = false;
  const cleared = card.querySelector("#diet-progress-cleared");
  cleared.hidden = !plan.clearedLevel;
  cleared.textContent = plan.clearedLevel ? `Level ${plan.clearedLevel} cleared last week.` : "";
  card.querySelector("#diet-progress-day").textContent = `Day ${editableDays} of ${plan.days.length}`;
  card.querySelector("#diet-progress-count").textContent = `${completed} / ${total} check-ins · ${percentage}%`;
  const meter = card.querySelector("#diet-progress-bar");
  meter.max = total;
  meter.value = completed;
  card.querySelector("#diet-progress-marker").style.left = `${required * 100 / total}%`;
  card.querySelector("#diet-progress-target").textContent = `Weekly target: ${required} of ${total} (at least ${plan.target ?? 80}%).`;
  card.querySelector("#diet-progress-message").textContent = left === 0
    ? (plan.hasNextLevel ? "Target reached. Keep it up to move up on Monday." : "Target reached.")
    : `${left} more ${left === 1 ? "check-in" : "check-ins"} to reach this week’s target.`;
  const counts = new Map();
  for (const input of checkIns) counts.set(input.dataset.rule, (counts.get(input.dataset.rule) ?? 0) + 1);
  card.querySelector("#diet-progress-rules").replaceChildren(...plan.rules.map(({ code, text }) => {
    const item = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = text;
    const count = document.createElement("strong");
    count.textContent = `${counts.get(code) ?? 0} / ${plan.days.length} days`;
    item.append(name, count);
    return item;
  }));
}

function exerciseDayRow(day) {
  const row = document.createElement("div");
  row.className = "exercise-day";
  const name = document.createElement("span");
  name.textContent = formatDate(day.date, dayName);
  const date = document.createElement("time");
  date.dateTime = day.date;
  date.textContent = formatDate(day.date, shortDate);
  name.append(" ", date);
  row.append(name);

  const goal = state.customExercise ?? state.goal;
  const metrics = [goal.steps && "steps", goal.walkMinutes && "walks"].filter(Boolean);
  for (const metric of metrics) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = day.date;
    input.checked = day[metric];
    input.dataset.editable = String(day.editable);
    input.dataset.metric = metric;
    input.setAttribute("aria-label", `${formatDate(day.date, dayName)} ${metric === "steps" ? "step goal" : "walks after every meal"}`);
    label.append(input);
    row.append(label);
  }
  return row;
}

function showWorkout() {
  const video = state.videos.find(item => item.type === workoutTypes.value);
  document.querySelector("#exercise-video").hidden = !video;
  if (!video) return;
  document.querySelector("#exercise-video-title").textContent = video.title;
  document.querySelector("#exercise-video-details").textContent = `${video.minutes} min · ${video.intensity}`;
  document.querySelector("#exercise-video-link").href = video.url;
}

function exerciseRules(plan) {
  const { steps, stepDays = 7 } = plan.customExercise ?? plan.goal;
  const stepRule = steps && `At least ${steps.toLocaleString("en-MY")} steps on ${stepDays} of 7 days each week`;
  if (plan.customExercise) {
    const { walkMinutes, walkDays, workouts } = plan.customExercise;
    return [
      stepRule,
      walkMinutes && `${walkMinutes} min after every meal on ${walkDays} days each week`,
      ...workouts.map(workout => [workout.name, ...workoutMeasures(workout), `${workout.times}× per week`].join(" · ")),
    ].filter(Boolean);
  }
  const { goal } = plan;
  const rules = [
    stepRule,
    `At least ${goal.workouts} workouts a week, ${goal.workoutMinutes} minutes or more each`,
  ];
  if (goal.walkMinutes) rules.push(`Walk for at least ${goal.walkMinutes} minutes after every meal`);
  return rules;
}

function workoutMeasures(workout) {
  return [workoutCategories[workout.category], ...workoutDetails(workout)].filter(Boolean);
}

function workoutSessionLabel(session, date) {
  return `Session ${session} done` + (date ? ` · ${formatDate(date, shortDate)}` : "");
}

function workoutProgressText(workout) {
  return [...workoutMeasures(workout), `${workout.sessions.length} / ${workout.times} sessions done`].join(" · ");
}

function workoutCard(workout, days, trainerId) {
  const card = document.createElement("article");
  card.className = "assigned-workout";
  const heading = document.createElement("h3");
  heading.textContent = workout.name;
  const progress = document.createElement("p");
  progress.textContent = workoutProgressText(workout);
  progress.dataset.workoutProgress = "";
  card.append(heading, progress);
  if (workout.instructions) {
    const notes = document.createElement("p");
    notes.className = "workout-instructions";
    notes.textContent = workout.instructions;
    card.append(notes);
  }
  if (workout.link) {
    const link = document.createElement("a");
    link.href = workout.link;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Open workout link";
    card.append(link);
  }
  if (trainerId && workout.photos?.length) {
    const gallery = document.createElement("div");
    gallery.className = "workout-photos";
    for (const [index, id] of workout.photos.entries()) {
      const photo = document.createElement("a");
      photo.target = "_blank";
      photo.rel = "noopener";
      const image = document.createElement("img");
      image.alt = `${workout.name} demonstration photo ${index + 1}`;
      image.loading = "lazy";
      openCoachMedia(trainerId, `workout-${id}`).then(url => {
        if (!url) return;
        photo.href = url;
        image.src = url;
      });
      photo.append(image);
      gallery.append(photo);
    }
    card.append(gallery);
  }

  const dateLabel = document.createElement("label");
  dateLabel.textContent = "Date for new sessions ";
  const date = document.createElement("select");
  date.dataset.workoutDate = "";
  date.replaceChildren(...days.filter(day => day.editable).map(day =>
    new Option(formatDate(day.date, fullDate), day.date)));
  date.selectedIndex = date.options.length - 1;
  dateLabel.append(date);
  card.append(dateLabel);
  const sessions = document.createElement("div");
  sessions.className = "assigned-sessions";
  for (let session = 1; session <= workout.times; session += 1) {
    const existing = workout.sessions.find(entry => entry.session === session);
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = Boolean(existing);
    input.dataset.workout = workout.id;
    input.dataset.session = String(session);
    label.append(input, workoutSessionLabel(session, existing?.date));
    sessions.append(label);
  }
  card.append(sessions);
  return card;
}

function displayExercise(plan) {
  const current = plan.customExercise ?? plan.goal;
  const withWalks = Boolean(current.walkMinutes);
  const withSteps = Boolean(current.steps);
  const withDailyCheck = withSteps || withWalks;
  const hasWorkouts = !plan.customExercise || Boolean(plan.customExercise.workouts.length);
  document.querySelector("#diet-week-title").textContent = withWalks ? "Daily activity" : withSteps ? "Daily steps" : "This week";
  const columnLabels = document.querySelector("#exercise-day-labels");
  columnLabels.hidden = !withDailyCheck;
  columnLabels.classList.toggle("with-walks", withWalks && withSteps);
  document.querySelector("#exercise-step-column").hidden = !withSteps;
  document.querySelector("#exercise-walk-column").hidden = !withWalks;
  daysList.classList.add("exercise-days");
  daysList.classList.toggle("with-walks", withWalks && withSteps);
  daysList.hidden = !withDailyCheck;
  const daily = [withSteps && "check Steps when you reach your step goal",
    withWalks && "check Walks when you walk after every meal"].filter(Boolean);
  const instruction = plan.customExercise?.workouts.length ? "Mark each assigned workout session as done." : "";
  const dailyInstruction = daily.length ? daily.join(" and ") + "." : "";
  const checkIn = [dailyInstruction.charAt(0).toUpperCase() + dailyInstruction.slice(1), instruction].filter(Boolean).join(" ");
  document.querySelector("#plan-check-instruction").textContent = !withDailyCheck && !hasWorkouts
    ? "No exercise goals are set for this level."
    : (plan.hasNextLevel ?? plan.level < exerciseTitles.length)
    ? checkIn + " Meet all your exercise goals this week to move up next Monday."
    : checkIn;
  assignedWorkouts.hidden = !hasWorkouts;
  assignedList.replaceChildren(...(plan.customExercise?.workouts ?? []).map(workout =>
    workoutCard(workout, plan.days, plan.trainer?.trainerId ?? "oppa")));
  counts.hidden = Boolean(plan.customExercise);
  const cardioIndex = plan.customExercise?.workouts.findIndex(workout => workout.category === "cardio");
  const guideCard = cardioIndex === undefined ? workoutGuideHome : assignedList.children[cardioIndex];
  (guideCard ?? workoutGuideHome).append(workoutGuide);
  workoutGuide.hidden = !plan.videos.length;
  if (plan.videos.length) {
    const selected = workoutTypes.value;
    workoutTypes.replaceChildren(...plan.videos.map(video => new Option(video.type, video.type)));
    if (plan.videos.some(video => video.type === selected)) workoutTypes.value = selected;
    showWorkout();
  }
  if (plan.customExercise) {
    return;
  }
  counts.querySelectorAll("output").forEach(output => {
    output.value = plan.counts[output.dataset.count];
  });
  const { goal } = plan;
  document.querySelector("#exercise-workout-target").textContent =
    `At least ${goal.workoutMinutes} min each · ${goal.workouts} sessions per week`;
}

function showLevelProgress(plan) {
  const section = document.querySelector("#programme-progress");
  section.hidden = !plan.levelCount;
  if (section.hidden) return;
  const finished = Boolean(plan.completedWeek);
  const cleared = finished ? plan.levelCount : plan.level - 1;
  const bar = section.querySelector("progress");
  bar.max = plan.levelCount;
  bar.value = cleared;
  section.querySelector("#programme-progress-title").textContent = exercise ? "Exercise level progress" : "Diet level progress";
  section.querySelector("#programme-progress-count").textContent = `${cleared} of ${plan.levelCount} levels cleared`;
  section.querySelector("#programme-progress-status").textContent = plan.maintenance
    ? "Milestone · All levels complete. Keep logging your final-level commitments in Maintenance mode."
    : finished ? `Milestone · All ${exercise ? "exercise" : "diet"} levels complete. Maintenance starts once both tracks are cleared.` : "";
}

function displayPlan(plan, deadline = Date.now() + Math.max(1000, plan.refreshIn + 250)) {
  overlayCheckIns(exercise ? "exercise" : "diet", plan);
  state = plan;
  showDietReviews(currentPane === "diet");
  const reviewAvailable = ["active", "choose", "scheduled", "waiting", "coach-scheduled"].includes(plan.state);
  showCalorieReview(currentPane === "diet" && !exercise && (isAdmin || reviewAvailable));
  programmeStage.hidden = plan.state !== "active" || !plan.levelCount;
  if (!programmeStage.hidden) {
    const track = exercise ? "Exercise" : "Diet";
    programmeStage.textContent = plan.maintenance
      ? `${track} · Maintenance · All ${plan.levelCount} ${plan.levelCount === 1 ? "level" : "levels"} cleared`
      : `${track} · Level ${plan.level} of ${plan.levelCount}`;
  }
  document.querySelector("#steady-coach-pace").hidden = plan.state !== "active";
  startForm.hidden = plan.state !== "choose";
  const coachWaiting = ["waiting", "paused", "coach-scheduled", "rules-pending"].includes(plan.state);
  scheduled.hidden = !coachWaiting && plan.state !== "scheduled";
  active.hidden = plan.state !== "active";
  reset.hidden = plan.state === "choose" || coachWaiting;

  if (coachWaiting) {
    coach.hidden = true;
    const track = exercise ? "exercise" : "diet";
    if (plan.state === "rules-pending") {
      showCoach("ready", ["We’ll take it one meal at a time.", ""]);
      scheduled.textContent = "Your diet rules are being set up.";
    } else if (plan.state === "waiting") {
      scheduled.textContent = exercise ? "Waiting for your coach to apply an exercise plan."
        : "Waiting for your coach to apply a diet plan.";
    } else {
      const name = plan.planName ? `Your coach’s plan, ${plan.planName},` : `Your coach’s ${track} plan`;
      const start = `${name} starts ${formatDate(plan.start, fullDate)}.`;
      scheduled.textContent = plan.state === "paused" ? `Your default ${track} plan is paused. ${start}` : start;
    }
  } else if (plan.state === "choose") {
    showCoach("ready", [exercise ? "Let’s get moving." : "Let’s start with one meal.", "Pick a Monday to start your plan."]);
    if (!selectedMonday || selectedMonday < plan.firstMonday) {
      selectMonday(plan.firstMonday);
      visibleMonth = plan.firstMonday.slice(0, 7);
    }
    if (visibleMonth < plan.firstMonday.slice(0, 7)) visibleMonth = plan.firstMonday.slice(0, 7);
    renderStartCalendar();
  } else if (plan.state === "scheduled") {
    showCoach("ready", "scheduled");
    const commitment = exercise ? "Your exercise plan" : "Your diet plan";
    scheduled.textContent = `${commitment} starts ${formatDate(plan.start, fullDate)}.`;
  } else {
    const levelId = plan.levelId ?? plan.level;
    poster.dataset.level = plan.trainer ? plan.level : levelId;
    poster.querySelector("#diet-level").textContent = plan.maintenance ? "Maintenance mode" : `Level ${plan.level}`;
    showLevelProgress(plan);
    const title = poster.querySelector("#diet-poster-title");
    title.textContent = (exercise ? exerciseTitles : posterTitles)[(plan.trainer ? plan.level : levelId) - 1] ?? "";
    title.hidden = !title.textContent;
    const rules = exercise ? exerciseRules(plan) : plan.rules.map(rule => rule.text);
    poster.querySelector("#diet-rules").replaceChildren(...rules.map(text => {
      const item = document.createElement("li");
      item.textContent = text;
      return item;
    }));
    if (exercise) {
      daysList.replaceChildren(...plan.days.map(exerciseDayRow));
      displayExercise(plan);
      updateExerciseCoach(plan);
    } else if (plan.rules.length) {
      const today = plan.days.findLast(day => day.editable)?.date;
      document.querySelector("#plan-check-instruction").textContent = "Open a day and check each rule you followed.";
      daysList.replaceChildren(...plan.days.map(day => dietRuleDayRow(day, plan.rules, day.date === today)));
      checkWeek.textContent = "Check all rules so far";
      uncheckWeek.textContent = "Uncheck all rules so far";
    } else {
      document.querySelector("#plan-check-instruction").textContent = "Check in for each day.";
      daysList.replaceChildren(...plan.days.map(dayRow));
      checkWeek.textContent = "Check all days so far";
      uncheckWeek.textContent = "Uncheck all days so far";
    }
    if (!exercise) updateDietWeeklyProgress(plan);
  }

  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refreshPlan, deadline - Date.now());
}

async function planRequest(change, path = exercise ? "/api/exercise" : "/api/diet") {
  if (change) reusablePlan = undefined;
  const response = await requestSteady(path, change && {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(change),
  });
  const result = await response.json().catch(() => ({}));
  if (response.status === 401) window.location.replace("/");
  if (!response.ok) {
    const error = new Error(result.error || "Couldn’t complete that request. Please try again.");
    error.status = response.status;
    throw error;
  }
  if (change && (path === "/api/diet" || path === "/api/exercise")) progressView.invalidate();
  return result;
}

async function runPlanTask(task, undo) {
  if (busy) return;
  busy = true;
  let refreshNeeded = false;
  showPlanError();
  updateControls();
  try {
    await task();
  } catch (error) {
    if (error.status === 401) window.location.replace("/");
    undo?.();
    showPlanError(error.code === "permission-denied" ? "You don’t have access to that action."
      : error instanceof TypeError || ["unavailable", "deadline-exceeded"].includes(error.code) ? "Couldn’t connect. Please try again."
      : error.message);
    refreshNeeded = error.status === 409;
  } finally {
    busy = false;
    updateControls();
    if (refreshNeeded) resetDialog.close();
    if (programmeRequested) openProgramme();
    else if (refreshNeeded) refreshPlan();
  }
}

function updateCheckInFeedback() {
  const canRetry = [...checkInErrors.values()].some(entry => entry.batch);
  checkInPending.hidden = !checkInDrafts.has(currentPane);
  checkInSaving.hidden = !savingCheckIns.size;
  checkInError.textContent = [...checkInErrors.values()].map(entry => entry.message).join(" ");
  checkInError.hidden = !checkInErrors.size;
  retryCheckIns.hidden = !canRetry;
  if (checkInDrafts.size || savingCheckIns.size || canRetry) window.addEventListener("beforeunload", warnBeforeUnload);
  else window.removeEventListener("beforeunload", warnBeforeUnload);
  updateControls();
}

function sameCheckInPlan(batch, plan) {
  return batch?.revision === plan.revision && batch?.week === plan.week &&
    batch?.assignmentRevision === (plan.trainer?.revision ?? null);
}

function applyCheckIn(plan, edit) {
  const { action, date, checked, rule, metric, workout, session, value } = edit;
  if (action === "count") {
    plan.counts[metric] = value;
  } else if (action === "workout") {
    const item = plan.customExercise.workouts.find(item => item.id === workout);
    item.sessions = item.sessions.filter(entry => entry.session !== session);
    if (checked) item.sessions.push({ session, date });
  } else {
    const day = plan.days.find(day => day.date === date);
    if (rule === undefined) day[metric ?? "checked"] = checked;
    else {
      const rules = new Set(day.checkedRules);
      if (checked) rules.add(rule);
      else rules.delete(rule);
      day.checkedRules = [...rules];
      day.checked = rules.size === plan.rules.length;
    }
  }
}

function overlayCheckIns(track, plan) {
  if (plan.state !== "active") return;
  for (const batch of [savingCheckIns.get(track)?.batch, checkInErrors.get(track)?.batch, checkInDrafts.get(track)]) {
    if (!sameCheckInPlan(batch, plan)) continue;
    for (const { edit } of batch.changes.values()) applyCheckIn(plan, edit);
  }
}

function stageCheckIn(key, edit, before, after) {
  const track = currentPane;
  let draft = checkInDrafts.get(track);
  if (!sameCheckInPlan(draft, state)) {
    if (draft) checkInErrors.set(track, { message: "The plan or week changed before your earlier check-ins could save." });
    draft = { week: state.week, revision: state.revision, assignmentRevision: state.trainer?.revision ?? null, changes: new Map() };
  }
  const previous = draft.changes.get(key);
  if (previous) before = previous.before;
  if (before === after) draft.changes.delete(key);
  else draft.changes.set(key, { before, edit: edit.action === "count" ? { ...edit, expected: before } : edit });
  if (draft.changes.size) checkInDrafts.set(track, draft);
  else checkInDrafts.delete(track);
  applyCheckIn(state, edit);
}

function flushCheckIns(track) {
  const saving = savingCheckIns.get(track);
  if (saving) return saving.done;
  const failed = checkInErrors.get(track)?.batch;
  const batch = failed ?? checkInDrafts.get(track);
  if (!batch) return Promise.resolve(true);
  if (!failed) checkInDrafts.delete(track);
  checkInErrors.delete(track);
  const job = { batch };
  savingCheckIns.set(track, job);
  updateCheckInFeedback();
  job.done = (async () => {
    const { changes, ...plan } = batch;
    const edits = [...changes.values()].map(entry => entry.edit);
    try {
      await planRequest({ action: "check-ins", ...plan, changes: edits }, `/api/${track}`);
      if (edits.some(edit => edit.action === "day" && edit.checked && (track === "diet" || edit.metric === "steps"))) {
        void requestCoachMoment(track, { showPopup: () => currentPane === track && !signingOut });
      }
    } catch (error) {
      const title = track === "diet" ? "Diet" : "Exercise";
      checkInErrors.set(track, { message: `${title} check-ins couldn’t save. ${error.message || "Try again."}`,
        batch: error.status === 409 ? undefined : batch });
      progressView.invalidate();
      return false;
    } finally {
      reusablePlan = undefined;
      savingCheckIns.delete(track);
      updateCheckInFeedback();
      if (currentPane === track && !signingOut) refreshPlan();
    }
    return currentPane !== track || signingOut ? flushCheckIns(track) : true;
  })();
  return job.done;
}

retryCheckIns.addEventListener("click", () => {
  for (const track of checkInErrors.keys()) {
    if (checkInErrors.get(track).batch) void flushCheckIns(track);
  }
});

function warnBeforeUnload(event) {
  event.preventDefault();
  event.returnValue = "";
}

function refreshPlan(reuse = false, signedInAccount) {
  if (!isProgrammePane()) return;
  if (busy) {
    refreshTimer = setTimeout(refreshPlan, 400);
    return;
  }
  const track = currentPane;
  const cached = reuse && reusablePlan?.until > Date.now() ? reusablePlan.snapshot : undefined;
  if (!cached) reusablePlan = undefined;
  return runPlanTask(async () => {
    planLoading.hidden = Boolean(cached);
    retry.hidden = true;
    try {
      const snapshot = cached ?? await loadMemberPlanSnapshot(memberId, signedInAccount);
      const plan = await snapshot.read(track);
      updateCoachLink(snapshot.linked, false);
      if (!cached && !snapshot.linked && !document.hidden) {
        reusablePlan = { snapshot, until: Math.min(Date.now() + dashboardReuseMs, snapshot.refreshAt) };
      }
      if (currentPane === track) displayPlan(plan, snapshot.refreshAt + 250);
    } finally {
      planLoading.hidden = true;
    }
  }, () => {
    reusablePlan = undefined;
    retry.hidden = false;
    confirmCoachLink();
  });
}

window.addEventListener("pageshow", event => {
  if (!event.persisted) return;
  reusablePlan = undefined;
  progressView.invalidate();
  syncCoachTeam();
  refreshPlan();
});

document.addEventListener("visibilitychange", () => {
  reusablePlan = undefined;
  progressView.invalidate();
  if (document.hidden) return;
  syncCoachTeam();
  refreshPlan();
});

calendarPrevious.addEventListener("click", () => shiftCalendarMonth(-1));
calendarNext.addEventListener("click", () => shiftCalendarMonth(1));

calendarDays.addEventListener("click", event => {
  const date = event.target.closest("button:not(:disabled)[data-date]")?.dataset.date;
  if (date) selectMonday(date);
});

startForm.addEventListener("submit", event => {
  event.preventDefault();
  runPlanTask(async () => {
    displayPlan(await planRequest({ action: "start", date: selectedMonday }));
    if (scheduled.hidden) heading.focus();
    else scheduled.focus();
  });
});

function stageDayCheckIn(input, checked) {
  const date = input.value;
  const { metric, rule } = input.dataset;
  const day = state.days.find(day => day.date === date);
  const before = rule ? day.checkedRules.includes(rule) : day[metric ?? "checked"];
  stageCheckIn(`${date}:${rule ?? metric ?? "day"}`, { action: "day", date, checked, metric, rule }, before, checked);
  input.checked = checked;
  return day;
}

daysList.addEventListener("change", event => {
  const input = event.target;
  if (!input.matches('input[type="checkbox"]:enabled') || state?.state !== "active") return;
  const day = stageDayCheckIn(input, input.checked);
  if (exercise) updateExerciseCoach(state);
  else {
    if (input.dataset.rule) updateDietRuleDay(day.date, day.checkedRules);
    updateDietWeeklyProgress(state);
  }
  updateCheckInFeedback();
});

assignedList.addEventListener("change", event => {
  const input = event.target;
  if (!input.matches("input[data-workout]:enabled") || state?.state !== "active") return;
  const { workout } = input.dataset;
  const session = Number(input.dataset.session);
  const item = state.customExercise.workouts.find(item => item.id === workout);
  const before = item.sessions.find(entry => entry.session === session)?.date ?? null;
  const checked = input.checked;
  const card = input.closest(".assigned-workout");
  const date = checked ? card.querySelector("select").value : before;
  stageCheckIn(`${workout}:${session}`, { action: "workout", workout, session, date, checked }, before, checked ? date : null);
  input.nextSibling.textContent = workoutSessionLabel(session, checked && date);
  card.querySelector("[data-workout-progress]").textContent = workoutProgressText(item);
  updateExerciseCoach(state);
  updateCheckInFeedback();
});

counts.addEventListener("click", event => {
  const button = event.target.closest("button[data-metric]");
  if (!button || button.disabled || state?.state !== "active") return;
  const { metric, delta } = button.dataset;
  const before = state.counts[metric];
  const value = before + Number(delta);
  stageCheckIn(metric, { action: "count", metric, value }, before, value);
  counts.querySelector(`[data-count="${metric}"]`).value = value;
  updateExerciseCoach(state);
  updateCheckInFeedback();
});

workoutTypes.addEventListener("change", showWorkout);

function updateDietWeek(checked) {
  const days = new Set();
  for (const input of daysList.querySelectorAll('input[data-editable="true"]:enabled')) {
    if (input.checked !== checked) days.add(stageDayCheckIn(input, checked));
  }
  for (const day of days) updateDietRuleDay(day.date, day.checkedRules);
  updateDietWeeklyProgress(state);
  updateCheckInFeedback();
}

checkWeek.addEventListener("click", () => updateDietWeek(true));
uncheckWeek.addEventListener("click", () => updateDietWeek(false));

reset.addEventListener("click", () => {
  resetRevision = state.revision;
  document.querySelector("#diet-reset-warning").textContent = state.linked
    ? "This clears your diet and exercise check-ins. Plans your coach has applied will still apply."
    : "This clears both your diet and exercise tracking and start dates. You can then choose a new Monday.";
  resetDialog.showModal();
  showPlanError();
});

resetCancel.addEventListener("click", () => resetDialog.close());
resetDialog.addEventListener("cancel", event => {
  if (busy) event.preventDefault();
});

resetConfirm.addEventListener("click", () => {
  runPlanTask(async () => {
    const plan = await planRequest({ action: "reset-plan", revision: resetRevision });
    checkInDrafts.clear();
    checkInErrors.clear();
    updateCheckInFeedback();
    selectedMonday = undefined;
    displayPlan(plan);
    resetDialog.close();
    if (plan.state === "choose") startForm.focus();
    else heading.focus();
    saved.textContent = "Plan reset.";
  });
});

signOut.addEventListener("click", async () => {
  signingOut = true;
  updateControls();
  dashboardError.hidden = true;
  try {
    const results = await Promise.all(["diet", "exercise"].map(flushCheckIns));
    if (!results.every(Boolean)) return;
    await planRequest({}, "/api/account/sign-out");
    window.location.replace("/");
  } catch (error) {
    dashboardError.textContent = error instanceof TypeError ? "Couldn’t connect. Please try again." : error.message;
    dashboardError.hidden = false;
  } finally {
    signingOut = false;
    updateControls();
  }
});

retry.addEventListener("click", () => refreshPlan());

main.addEventListener("click", event => {
  const tab = event.target.closest("a[data-dashboard-pane]");
  if (!tab || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (tab.href !== location.href) navigateDashboard(new URL(tab.href));
});
window.addEventListener("popstate", () => openDashboard(new URL(location.href), true));

export function initializeDashboard(account) {
  memberId = account.id;
  const badge = messagesTab.querySelector("[data-trainer-unread]");
  void loadDirectMessagesUI().then(({ subscribeUnread }) => subscribeUnread(unread => { badge.hidden = !unread; },
    () => { badge.hidden = true; })).catch(() => undefined);
  const ready = openDashboard(new URL(location.href), false, account);
  if (!isProgrammePane()) confirmCoachLink();
  void Promise.resolve(ready).then(startCoachMoments, startCoachMoments);
}
