import { el, panel, link, btn, saveButton, label, field, feedback } from "/utils/ui/controls/controls.js";
import { api, post } from "/utils/ui/action_gateway/action_gateway.js?v=coach-intro-1";
import { adjacentMonth, renderMondayCalendar } from "/utils/ui/monday_calendar/monday_calendar.js";
import { coachTeamOptions } from "/utils/ui/coach_team_choices/coach_team_choices.js";

const dateFormat = new Intl.DateTimeFormat("en-MY", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});
const date = (value, format = dateFormat) => format.format(new Date(value + "T00:00:00Z"));
const kg = grams => (grams / 1000).toLocaleString("en-MY", { maximumFractionDigits: 3 }) + " kg";

function coachProfileCard(profile, linked = false) {
  const card = panel(profile.name);
  if (profile.introduction) {
    const introduction = el("p", profile.introduction);
    introduction.style.whiteSpace = "pre-wrap";
    introduction.style.overflowWrap = "anywhere";
    card.append(introduction);
  }
  if (profile.cv) {
    card.append(link("Download coach CV (PDF)", profile.cv, "account-button"));
  } else if (linked) {
    card.append(el("p", "No CV uploaded yet.", "trainer-hint"));
  }
  if (profile.photos[0]) {
    const image = el("img", undefined, "trainer-portrait");
    image.src = profile.photos[0];
    image.alt = profile.name;
    card.append(image);
  }
  return card;
}

function coachTeamCard(info, pane) {
  const card = panel("Steady coach team");
  const form = el("form", undefined, "trainer-form");
  const choices = el("fieldset", undefined, "coach-team-choices");
  choices.append(el("legend", "Choose a team"), coachTeamOptions(info.coachTeam));
  const save = saveButton("Save team");
  form.append(choices, save);
  form.addEventListener("submit", event => {
    event.preventDefault();
    const coachTeam = form.elements.coachTeam.value;
    pane.run("Saving your team…", async () => {
      try {
        const saved = await post("/api/account/coach-team", { coachTeam });
        pane.saveCoachTeam(info, saved.coachTeam);
        pane.message("Coach team saved.");
      } catch (error) {
        if (error.status !== 409) throw error;
        pane.showCoaches(await api("/api/trainer"));
      }
    }, save);
  });
  card.append(form);
  return card;
}

function studentLinkPage(info, pane) {
  const { content, message, run } = pane;
  content.replaceChildren();
  if (info.returnMonday) content.append(el("p", `Your Steady plans resume on ${date(info.returnMonday)}.`, "trainer-hint"));
  if (info.profile) {
    const card = coachProfileCard(info.profile, true);
    if (info.studentName) card.append(el("p", `Student: ${info.studentName}`));
    if (info.scheduledMonday) card.append(el("p", `Coach plan changes are scheduled for Monday, ${date(info.scheduledMonday)}.`));
    const dialog = el("dialog", undefined, "account-dialog");
    dialog.append(el("h2", "Unlink your coach?"),
      el("p", "Your coach will lose access to your progress immediately. Any active custom plan will return to your previous Steady level next Monday."));
    const actions = el("div", undefined, "diet-reset-actions");
    const confirm = btn("Unlink coach", () => run("Unlinking coach…", async () => {
      const result = await post("/api/trainer", { action: "disconnect", linkId: info.linkId });
      dialog.close();
      pane.showCoaches(result);
      content.querySelector("input:checked")?.focus();
      message("Coach unlinked.");
    }, confirm), "button");
    actions.append(btn("Cancel", () => dialog.close()), confirm);
    dialog.append(actions);
    card.append(btn("Unlink coach", () => dialog.showModal()), dialog);
    content.append(card);
    return;
  }
  const card = panel("Link a personal coach");
  const form = el("form", undefined, "trainer-form");
  const code = field("", {
    required: true, minLength: 6, maxLength: 6, pattern: "[A-Za-z0-9]{6}", autocapitalize: "characters", spellcheck: false,
  });
  code.autocomplete = "off";
  const previewButton = saveButton("Find coach");
  const preview = el("div");
  form.append(label("Coach invite code", code), previewButton);
  code.addEventListener("input", () => preview.replaceChildren());
  form.addEventListener("submit", event => {
    event.preventDefault();
    const invite = code.value.toUpperCase();
    run("Finding coach…", async () => {
      const result = await post("/api/trainer", { action: "preview", code: invite });
      if (code.value.toUpperCase() !== invite) return;
      const profile = coachProfileCard(result.profile);
      profile.append(el("p", "Linking lets this coach see your progress and weight history and customise your plans."));
      const confirm = btn("Link coach", () => run("Linking coach…", async () => {
        pane.showCoaches(await post("/api/trainer", { action: "link", code: invite }));
        const linkedName = content.querySelector("h2");
        linkedName.tabIndex = -1;
        linkedName.focus();
        message("Coach linked.");
      }, confirm), "button");
      profile.append(confirm);
      preview.replaceChildren(profile);
    }, previewButton);
  });
  card.append(form);
  content.append(coachTeamCard(info, pane), card, preview);
}

function weightTrend(entries, edit, editableWeek) {
  const card = panel("Weight history");
  const ordered = [...entries].sort((a, b) => a.period === "start" ? -1 :
    b.period === "start" ? 1 : a.period.localeCompare(b.period));
  if (!ordered.length) {
    card.append(el("p", "No weights recorded yet."));
    return card;
  }
  const first = ordered[0];
  const latest = ordered.at(-1);
  const change = latest.grams - first.grams;
  card.append(el("p", ordered.length > 1
    ? `${kg(latest.grams)} latest · ${change > 0 ? "+" : change < 0 ? "−" : ""}${kg(Math.abs(change))} since first entry`
    : `${kg(latest.grams)} recorded`, "trainer-weight-summary"));
  if (ordered.length > 1) {
    const chart = el("canvas", undefined, "weight-chart");
    chart.setAttribute("role", "img");
    chart.setAttribute("aria-label", `Weight trend from ${kg(first.grams)} to ${kg(latest.grams)}`);
    chart.width = 740;
    chart.height = 186;
    const ctx = chart.getContext("2d");
    if (ctx) {
      const low = ordered.reduce((n, row) => Math.min(n, row.grams), Infinity);
      const high = ordered.reduce((n, row) => Math.max(n, row.grams), -Infinity);
      const range = Math.max(1000, high - low);
      const dated = ordered.filter(row => row.period !== "start");
      const time = row => Date.parse(row.period + "T00:00:00Z");
      const start = time(dated[0]) - (first.period === "start" ? 604800000 : 0);
      const span = Math.max(604800000, time(dated.at(-1)) - start);
      const points = ordered.map(row => ({
        x: 16 + 708 * ((row.period === "start" ? start : time(row)) - start) / span,
        y: 153 - (row.grams - low) / range * 116,
      }));
      ctx.strokeStyle = "#657553";
      ctx.lineWidth = 4;
      ctx.beginPath();
      points.forEach(({ x, y }, index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.stroke();
      ctx.fillStyle = "#465338";
      for (const { x, y } of points) {
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, 2 * Math.PI);
        ctx.fill();
      }
      card.append(chart);
    }
  }
  const list = el("ul", undefined, "trainer-weight-list");
  for (const item of [...ordered].reverse()) {
    const row = el("li");
    row.append(el("span", item.period === "start" ? "Starting weight" : "Week of " + date(item.period)),
      el("strong", kg(item.grams)));
    if (edit && (item.period === "start" || editableWeek(item.period))) {
      row.append(btn("Edit", () => edit(item), "account-button"));
    }
    list.append(row);
  }
  card.append(list);
  return card;
}

function weightPage(data, pane, selected = data.latestWeek) {
  const { content, message, run } = pane;
  const form = el("form", undefined, "trainer-form");
  const period = el("select");
  const weeklyOption = new Option("Weekly weigh-in", "week");
  weeklyOption.disabled = !data.latestWeek;
  period.append(weeklyOption, new Option("Starting weight", "start"));
  period.value = selected === "start" || !data.latestWeek ? "start" : "week";

  const firstMonday = data.firstWeek;
  const editableWeek = value => data.latestWeek && firstMonday && value >= firstMonday && value <= data.latestWeek;
  let week = selected && selected !== "start" && editableWeek(selected) ? selected : data.latestWeek;
  let month = week?.slice(0, 7);
  const calendar = el("fieldset", undefined, "diet-calendar");
  calendar.append(el("legend", "Week beginning Monday"));
  const navigation = el("div", undefined, "diet-calendar-navigation");
  const previous = btn("Previous", () => moveMonth(-1));
  previous.setAttribute("aria-label", "Previous month");
  const next = btn("Next", () => moveMonth(1));
  next.setAttribute("aria-label", "Next month");
  const title = el("p");
  title.setAttribute("aria-live", "polite");
  navigation.append(previous, title, next);
  const weekdays = el("div", undefined, "diet-calendar-grid diet-calendar-weekdays");
  weekdays.setAttribute("aria-hidden", "true");
  weekdays.append(...["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(day => el("span", day)));
  const days = el("div", undefined, "diet-calendar-grid");
  days.setAttribute("role", "group");
  days.setAttribute("aria-label", "Weight calendar dates");
  const selection = el("p", undefined, "diet-calendar-selection");
  selection.setAttribute("aria-live", "polite");
  calendar.append(navigation, weekdays, days, selection);

  const weight = field("", { type: "number", min: "1", max: "1000", step: "0.001", required: true });
  weight.inputMode = "decimal";
  const submit = saveButton("Save weight");
  const remove = btn("Remove entry", () => save(null, remove));
  const key = () => period.value === "start" ? "start" : week;

  function showCalendar() {
    if (!month) return;
    previous.disabled = month <= firstMonday.slice(0, 7);
    next.disabled = month >= data.latestWeek.slice(0, 7);
    renderMondayCalendar({ month, first: firstMonday, last: data.latestWeek, selected: week, title, days });
  }

  function moveMonth(offset) {
    month = adjacentMonth(month, offset);
    showCalendar();
  }

  function refreshInput() {
    calendar.hidden = period.value === "start";
    selection.textContent = week ? "Selected " + date(week) : "";
    const entry = data.entries.find(item => item.period === key());
    weight.value = entry ? entry.grams / 1000 : "";
    remove.hidden = !entry;
  }

  function edit(entry) {
    period.value = entry.period === "start" ? "start" : "week";
    if (period.value === "week") {
      week = entry.period;
      month = week.slice(0, 7);
      showCalendar();
    }
    refreshInput();
    weight.focus();
  }

  function save(value, control) {
    const selected = key();
    if (!selected) return;
    run("Saving weight…", async () => {
      weightPage(await post("/api/weight", { period: selected, weight: value }), pane, selected);
      pane.onWeightSaved?.();
      message(value === null ? "Weight entry removed." : "Weight saved.");
    }, control);
  }

  days.addEventListener("click", event => {
    const button = event.target.closest("button:not(:disabled)[data-date]");
    if (!button) return;
    week = button.dataset.date;
    days.querySelectorAll("[data-date]").forEach(day => {
      day.setAttribute("aria-pressed", String(day === button));
    });
    refreshInput();
  });
  period.addEventListener("change", refreshInput);
  form.addEventListener("submit", event => { event.preventDefault(); save(weight.valueAsNumber, submit); });
  form.append(label("Entry type", period), calendar, label("Weight in kg", weight), submit, remove);
  const card = panel("Log weight");
  card.append(el("p", data.latestWeek ? "Choose a Monday from your plan start through this week."
    : "Weekly weigh-ins open on your plan start date. You can add your starting weight now."), form);
  content.replaceChildren(card, weightTrend(data.entries, edit, editableWeek));
  showCalendar();
  refreshInput();
  pane.selectStartingWeight = () => {
    if (period.value === "start") return;
    period.value = "start";
    refreshInput();
  };
}

export function studentPane(section, type, { updateCoachTeam, updateCoachLink, onWeightSaved }) {
  let coachInfo;
  const pane = {
    content: section.querySelector(".dashboard-pane-content"),
    onWeightSaved,
    ...feedback(section.querySelector('[role="status"]'), section.querySelector('[role="alert"]')),
    saveCoachTeam(info, team) {
      info.coachTeam = team;
      coachInfo = { ...coachInfo, coachTeam: team };
      updateCoachTeam(team);
    },
    showCoaches(info) {
      updateCoachTeam(info.coachTeam);
      updateCoachLink(Boolean(info.profile));
      const previous = coachInfo;
      if (previous && !previous.profile && !info.profile &&
          previous.coachTeam === info.coachTeam && previous.returnMonday === info.returnMonday) return;
      coachInfo = info;
      studentLinkPage(info, pane);
    },
  };
  const retry = section.querySelector("button");
  const progress = section.querySelector(".dashboard-load-bar");
  const weight = type === "weight";
  let loaded = false;
  let loading = false;
  let starting = false;
  let weekRange;

  async function load() {
    loading = true;
    progress.hidden = false;
    retry.hidden = true;
    try {
      loaded = await pane.run(weight ? "Loading your weight…" : "Loading your coaches…", async () => {
        const previousCoach = coachInfo;
        const data = await api(weight ? "/api/weight" : "/api/trainer");
        if (weight) {
          const range = `${data.firstWeek}/${data.latestWeek}`;
          if (!loaded || weekRange !== range) weightPage(data, pane, starting ? "start" : data.latestWeek);
          weekRange = range;
        } else if (coachInfo === previousCoach) {
          pane.showCoaches(data);
        }
      });
      retry.hidden = loaded;
    } finally {
      progress.hidden = true;
      loading = false;
    }
  }

  retry.addEventListener("click", load);
  return start => {
    starting = start;
    if (starting) pane.selectStartingWeight?.();
    if (!loading) load();
  };
}
