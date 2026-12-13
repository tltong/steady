import { el, panel, link, btn, saveButton, label, field, feedback } from "/utils/ui/controls/controls.js";
import { api, post } from "/utils/ui/action_gateway/action_gateway.js?v=coach-intro-1";
import { freshLevel, planEditor as sharedPlanEditor } from "/utils/ui/plan_editor/plan_editor.js?v=optional-workout-photos-1";
import { changeCoachMedia, changeCoachReference, loadCoachProfileMedia, openCoachMedia } from "/features/coach_media/coach_media_module.js?v=coach-delete-1";
import { COACH_INTRODUCTION_LIMIT, coachDashboard } from "/features/coaches/coaches_module.js?v=coach-intro-1";
import { weeklyProgress, workoutCategories, workoutDetails } from "/utils/ui/progress/progress.js?v=coach-reviews-1";

import { loadDirectMessagesUI } from "/features/coach_messages/coach_messages_module.js?v=direct-messages-2";

const outlet = document.querySelector("#trainer-content");
const nav = document.querySelector("#trainer-nav");
const heading = document.querySelector("#trainer-heading");
const dateFormat = new Intl.DateTimeFormat("en-MY", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});
const fullDay = new Intl.DateTimeFormat("en-MY", {
  weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});
const shortDate = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "UTC" });
const date = (value, format = dateFormat) => format.format(new Date(value + "T00:00:00Z"));

function studentUrl(student, tab, week) {
  const params = new URLSearchParams({ student });
  if (tab) params.set("tab", tab);
  if (week) params.set("week", week);
  return "/coach?" + params;
}

function navigation(items) {
  if (!nav.children.length) nav.append(...items.map(([text, url]) => link(text, url)));
  items.forEach(([, , current], index) => {
    const anchor = nav.children[index];
    if (current) anchor.setAttribute("aria-current", "page");
    else anchor.removeAttribute("aria-current");
  });
  nav.hidden = false;
}

function planEditor({ run, showError, message }, track, initial, opts) {
  return sharedPlanEditor(track, initial, {
    ...opts, run, showError, message,
    openPhoto: id => openCoachMedia(opts.trainerId, `workout-${id}`),
    uploadPhoto: file => api(`/api/trainer-media/${opts.trainerId}/workout`, { method: "POST", body: file }),
  });
}

function planListUrl(track) {
  return "/coach?tab=" + track + "-plans";
}

function editorUrl(track, id) {
  return planListUrl(track) + "&plan=" + encodeURIComponent(id);
}

function readLibraryPlan(track, id) {
  return api("/api/trainer?" + new URLSearchParams({ track, "saved-plan": id }));
}

function planLevelsView(track, levels, trainerId) {
  const content = document.createDocumentFragment();
  for (const [index, level] of levels.entries()) {
    const group = el("section", undefined, "coach-plan-level");
    group.append(el("h3", `Level ${index + 1}`));
    const list = el("ul");
    if (track === "diet") {
      group.append(el("p", `${level.threshold}% weekly target · Rules carry forward`));
      level.rules.forEach(rule => list.append(el("li", rule.text)));
    } else {
      if (level.steps) {
        const days = level.stepDays ?? Math.ceil(7 * (level.stepTarget ?? 80) / 100);
        group.append(el("p", `${level.steps.toLocaleString("en-MY")} steps a day · ${days} days per week`));
      }
      if (level.walkMinutes) group.append(el("p", `${level.walkMinutes} min walk after meals`));
      for (const workout of level.workouts) {
        const specs = [workoutCategories[workout.category], ...workoutDetails(workout), `${workout.times} sessions per week`].filter(Boolean);
        const item = el("li", `${workout.name} · ${specs.join(" · ")}`);
        if (workout.instructions) item.append(el("p", workout.instructions));
        if (workout.link) item.append(link("Workout link", workout.link));
        if (trainerId && workout.photos?.length) {
          const gallery = el("div", undefined, "workout-photos");
          for (const [index, id] of workout.photos.entries()) {
            const image = el("img");
            openCoachMedia(trainerId, `workout-${id}`).then(url => { if (url) image.src = url; });
            image.alt = `${workout.name} photo ${index + 1}`;
            image.loading = "lazy";
            gallery.append(image);
          }
          item.append(gallery);
        }
        list.append(item);
      }
    }
    if (list.children.length) group.append(list);
    content.append(group);
  }
  return content;
}

function defaultPlanReference(track, levels, use) {
  const details = el("details", undefined, "diet-panel trainer-panel");
  details.append(el("summary", `View default ${track} plan`), planLevelsView(track, levels), btn("Copy into editor", use));
  return details;
}

function removePlanControl(track, plan, onRemove) {
  const box = el("div");
  const dialog = el("dialog", undefined, "account-dialog");
  const title = el("h2", "Remove this plan?");
  title.id = "remove-plan-" + plan.id;
  dialog.setAttribute("aria-labelledby", title.id);
  const failure = el("p", undefined, "diet-error");
  failure.setAttribute("role", "alert");
  failure.hidden = true;
  dialog.append(title, el("p", `Remove “${plan.name}” from your saved plans? Student copies will stay in place.`), failure);
  const actions = el("div", undefined, "diet-reset-actions");
  const confirm = btn("Remove plan", async () => {
    confirm.disabled = true;
    cancel.disabled = true;
    failure.hidden = true;
    try {
      await post("/api/trainer", { action: "delete-library-plan", track, plan: plan.id, revision: plan.revision });
      dialog.close();
      onRemove();
    } catch (error) {
      failure.textContent = error.message;
      failure.hidden = false;
    } finally {
      confirm.disabled = cancel.disabled = false;
    }
  }, "button");
  const cancel = btn("Cancel", () => dialog.close());
  cancel.autofocus = true;
  actions.append(cancel, confirm);
  dialog.addEventListener("cancel", event => { if (confirm.disabled) event.preventDefault(); });
  dialog.append(actions);
  const remove = btn("Remove plan", () => {
    failure.hidden = true;
    dialog.showModal();
  });
  remove.setAttribute("aria-haspopup", "dialog");
  remove.setAttribute("aria-label", `Remove plan ${plan.name}`);
  box.append(remove, dialog);
  return box;
}

function savedPlanList({ message }, track, plans, counts) {
  const card = panel(`Saved ${track} plans`);
  const list = el("ul", undefined, "trainer-student-list");
  const empty = el("p", "No saved plans yet.");
  empty.hidden = Boolean(plans.length);
  const create = link(`New ${track} plan`, editorUrl(track, "new"), "button");
  for (const plan of plans) {
    const item = el("li", undefined, "saved-plan-row");
    const details = el("div");
    const countLabel = el("small", "Loading student count…");
    void counts.then(result => {
      const count = result?.get(plan.id) ?? 0;
      countLabel.textContent = result ? `${count} linked ${count === 1 ? "student" : "students"}` : "Student count unavailable";
    });
    details.append(link(plan.name, editorUrl(track, plan.id)), countLabel);
    item.append(details, removePlanControl(track, plan, () => {
      item.remove();
      empty.hidden = Boolean(list.children.length);
      (list.querySelector("a") ?? create).focus();
      message(`${plan.name} removed.`);
    }));
    list.append(item);
  }
  const actions = el("div", undefined, "trainer-row-actions");
  actions.append(create);
  card.append(actions, empty, list);
  return card;
}

function showSavedLibraryPlan(screen, track, plan, trainerId, fromStudent, focus = false, editing = false) {
  const { content, message } = screen;
  const heading = el("h2", plan.name);
  heading.tabIndex = -1;
  const actions = el("div", undefined, "trainer-row-actions");
  const reference = panel();
  reference.append(planLevelsView(track, plan.levels, trainerId));
  const editArea = el("section", undefined, "student-plan-edit");
  editArea.id = "saved-plan-editor";
  editArea.hidden = true;
  const name = field(plan.name, { required: true, maxLength: 80 });
  const { form } = planEditor(screen, track, plan.levels, {
    trainerId, completeWorkout: track === "exercise",
    save: async levels => {
      const updated = await post("/api/trainer", { action: "save-library-plan", track, plan: plan.id,
        revision: plan.revision, name: name.value, levels });
      showSavedLibraryPlan(screen, track, updated, trainerId, fromStudent, true);
      const count = updated.updatedStudents;
      message(count ? `Plan saved. Changes apply to ${count} ${count === 1 ? "student" : "students"} on ${date(updated.effectiveWeek, fullDay)}.` : "Plan saved.");
    },
  });
  form.prepend(label("Plan name", name));
  function openEditor() {
    reference.hidden = true;
    editArea.hidden = false;
    edit.setAttribute("aria-expanded", "true");
    edit.hidden = true;
    name.focus();
  }
  const edit = btn("Edit plan", openEditor);
  edit.setAttribute("aria-controls", editArea.id);
  edit.setAttribute("aria-expanded", "false");
  const close = btn("Close editor", () => {
    showSavedLibraryPlan(screen, track, plan, trainerId, fromStudent);
    content.querySelector('[aria-controls="saved-plan-editor"]').focus();
  });
  editArea.append(el("p", "Saved changes take effect the following Monday for students assigned to this plan."), close, form);
  actions.append(edit, removePlanControl(track, plan, () => {
    if (content.isConnected) location.replace(planListUrl(track) + "&deleted=1");
  }));
  const back = fromStudent ? link("Back to student’s plan", studentUrl(fromStudent, track))
    : link(`Back to ${track} plans`, planListUrl(track));
  content.replaceChildren(back, heading, actions, reference, editArea);
  if (editing) openEditor();
  else if (focus) heading.focus();
}

async function assignedPlanSheet(screen, track, student) {
  const { content, dashboard, message } = screen;
  const [data, plans] = await Promise.all([
    api("/api/trainer?" + new URLSearchParams({ student })), dashboard.plans(track),
  ]);
  const draft = data[track];
  const back = link("Back to student’s plan", studentUrl(student, track));
  if (!draft.levels) {
    content.replaceChildren(back, el("p", "This assigned plan is unavailable."));
    return;
  }
  if (plans.some(plan => plan.id === draft.sourcePlanId)) {
    if (content.isConnected) location.replace(studentPlanEditorUrl(track, student, draft.sourcePlanId));
    return;
  }
  const name = draft.planName || `Assigned ${track} plan`;
  const who = data.greetingName || data.username;
  const effective = date(data.firstMonday, fullDay);
  const { form } = planEditor(screen, track, draft.levels, {
    trainerId: dashboard.uid,
    startingLevel: draft.startingLevel ?? "",
    canContinue: draft.canContinue,
    saveLabel: "Save plan changes",
    save: async (levels, startingLevel) => {
      await post("/api/trainer", { action: "save-plan", student, track,
        levels, startingLevel, revision: draft.revision, week: data.firstMonday });
      await assignedPlanSheet(screen, track, student);
      message(`Plan saved for ${who}. Changes take effect ${effective}.`);
    },
  });
  content.replaceChildren(back, el("h2", name), el("p", `Assigned to ${who}. Changes take effect ${effective}.`), form);
}

function studentPlanEditorUrl(track, student, savedId) {
  const params = new URLSearchParams(savedId ? { fromStudent: student, edit: "1" } : { assignedStudent: student });
  const base = savedId ? editorUrl(track, savedId) : planListUrl(track);
  return base + "&" + params;
}

async function coachPlansPage(screen, track) {
  const { content, dashboard, message, page, run } = screen;
  const assignedStudent = page.searchParams.get("assignedStudent");
  if (assignedStudent) return assignedPlanSheet(screen, track, assignedStudent);
  const selected = page.searchParams.get("plan") ?? page.searchParams.get("template");
  const trainerId = dashboard.uid;
  if (selected && selected !== "new") {
    showSavedLibraryPlan(screen, track, await readLibraryPlan(track, selected), trainerId,
      page.searchParams.get("fromStudent"), false, page.searchParams.has("edit"));
    return;
  }
  if (!selected) {
    const plans = await dashboard.plans(track);
    if (!content.isConnected) return;
    const counts = plans.length ? dashboard.studentPlanCounts(track).catch(() => null) : null;
    content.replaceChildren(savedPlanList(screen, track, plans, counts));
    if (page.searchParams.has("deleted")) message("Plan removed.");
    return;
  }
  function showSaved(plan, text) {
    if (!content.isConnected) return;
    history.replaceState(null, "", editorUrl(track, plan.id));
    showSavedLibraryPlan(screen, track, plan, trainerId, null, true);
    message(text);
  }
  let writing = false;
  const adopt = btn("Adopt default plan", () => run("Saving the default plan…", async () => {
    writing = true;
    try {
      const plan = await post("/api/trainer", { action: "adopt-default-plan", track });
      showSaved(plan, "Default plan saved.");
    } finally {
      writing = false;
    }
  }, adopt), "button");
  const defaults = await dashboard.defaultPlan(track);
  const name = field("", { required: true, maxLength: 80 });
  const { form, use } = planEditor(screen, track, [freshLevel(track)], {
    trainerId, completeWorkout: track === "exercise",
    save: async levels => {
      if (writing) return;
      writing = true;
      adopt.disabled = true;
      try {
        const saved = await post("/api/trainer", { action: "save-library-plan", track, plan: null, name: name.value, levels });
        showSaved(saved, "Plan saved.");
      } finally {
        writing = false;
        adopt.disabled = false;
      }
    },
  });
  form.prepend(label("Plan name", name));
  const clear = btn("Clear default draft", () => run("", async () => {
    use([freshLevel(track)]);
    clear.hidden = true;
    if (name.value === `Default ${track} plan`) name.value = "";
  }));
  clear.hidden = true;
  const reference = defaultPlanReference(track, defaults, () => run("", async () => {
    use(defaults);
    if (!name.value) name.value = `Default ${track} plan`;
    clear.hidden = false;
    message(track === "exercise" ? "Default plan loaded. Add any missing workout links and instructions before saving."
      : "Default plan loaded. You can edit the rules and weekly targets before saving.");
  }));
  const actions = el("div", undefined, "trainer-row-actions");
  actions.append(adopt);
  content.replaceChildren(link(`Back to ${track} plans`, planListUrl(track)), el("h2", `New ${track} plan`),
    actions, reference, clear, form);
}

function studentPlanPicker({ run }, track, plans, draft, today, handlers) {
  const picker = el("form", undefined, "coach-student-plan-picker");
  const selection = el("select");
  selection.required = true;
  selection.add(new Option(`Choose a saved ${track} plan`, ""));
  const options = new Map(plans.map(plan => [plan.id, { ...plan, libraryId: plan.id }]));
  let preferred;
  function addAssignment(key, item, status, editable) {
    const match = item.sourcePlanId && options.get(item.sourcePlanId);
    const value = match && !match.status ? item.sourcePlanId : key;
    const name = item.name || "Coach plan";
    options.set(value, { name, levels: item.levels, status, editable, libraryId: match?.libraryId });
    return value;
  }
  if (draft.levels) preferred = addAssignment("assigned", {
    name: draft.planName, levels: draft.levels, sourcePlanId: draft.sourcePlanId,
  }, draft.effectiveWeek > today ? "Scheduled" : "Active", true);
  if (draft.active?.levels) addAssignment("active", draft.active, "Active", false);
  const preferredLibraryId = options.get(preferred)?.libraryId;
  for (const [value, item] of options) {
    const suffix = item.status ? ` · ${item.status}${item.libraryId ? "" : " (assigned copy)"}` : "";
    selection.add(new Option(item.name + suffix, value));
  }
  selection.value = preferred ?? "";
  const current = () => options.get(selection.value);
  const note = el("p", undefined, "trainer-hint");
  note.setAttribute("role", "status");
  const apply = saveButton("Apply plan");
  const view = btn("View plan", () => {
    const plan = current();
    if (!plan) return;
    run("Opening plan…", async () => {
      const details = plan.levels ? plan : await readLibraryPlan(track, plan.libraryId);
      if (plan === current()) handlers.view(details);
    }, view).then(() => { view.disabled = !current(); });
  });
  const edit = link("Edit plan", "#", "account-button");
  function update() {
    const choice = current();
    apply.disabled = !choice?.libraryId || choice.libraryId === preferredLibraryId;
    view.disabled = !choice;
    edit.hidden = !choice?.libraryId && !choice?.editable;
    if (!edit.hidden) edit.href = handlers.editorUrl(choice);
    note.textContent = choice ? `Plan selected · ${choice.name}${choice.status ? " · " + choice.status : ""}` : "";
    note.hidden = !choice;
  }
  selection.addEventListener("change", () => {
    handlers.close();
    update();
  });
  picker.addEventListener("submit", event => {
    event.preventDefault();
    if (apply.disabled) return;
    run("Applying plan…", async () => {
      selection.disabled = true;
      try {
        await handlers.apply(current().libraryId);
      } finally {
        selection.disabled = false;
      }
    }, apply);
  });
  const actions = el("div", undefined, "trainer-row-actions");
  actions.append(apply, view, edit);
  picker.append(label("Saved plan", selection), note, actions);
  if (!plans.length) picker.append(link(`Create a ${track} plan`, editorUrl(track, "new"), "account-button"));
  update();
  return picker;
}

async function studentList(screen) {
  const { content, dashboard, message, page } = screen;
  const summaries = dashboard.studentPlans().catch(() => null);
  const [identity, students] = await Promise.all([dashboard.identity(), dashboard.students()]);
  const card = panel("Linked students");
  if (!students.length) {
    card.append(el("p", "Share your invite code to link your first student."));
  } else {
    const list = el("ul", undefined, "trainer-student-list");
    const labels = new Map();
    for (const student of students) {
      const item = el("li");
      item.append(link(student.greetingName || student.username, studentUrl(student.id)));
      if (student.greetingName && student.greetingName !== student.username) {
        item.append(el("small", "@" + student.username, "trainer-hint"));
      }
      const status = el("small", "Loading plans…", "trainer-hint");
      item.append(status);
      labels.set(student.id, status);
      list.append(item);
    }
    card.append(list);
    void summaries.then(rows => {
      if (!rows) {
        for (const status of labels.values()) status.textContent = "Plan summaries unavailable";
        return;
      }
      for (const student of rows) {
        labels.get(student.id)?.replaceWith(...studentPlanLabels(student.plans));
      }
    });
  }
  content.replaceChildren(inviteCard(screen, identity), card);
  if (page.searchParams.get("status") === "student-unlinked" && content.isConnected) {
    history.replaceState(null, "", "/coach");
    message("Student unlinked.");
  }
}

function studentPlanLabels(plans) {
  return [["diet", "Diet"], ["exercise", "Exercise"]].map(([track, name]) => {
    const assignments = plans.filter(plan => plan.track === track);
    const current = assignments.find(plan => !plan.scheduled);
    const scheduled = assignments.find(plan => plan.scheduled);
    const showUpcoming = scheduled && (scheduled.name !== current?.name || !current);
    const planNames = [current?.name, showUpcoming && `${scheduled.name} · starts ${date(scheduled.week, shortDate)}`].filter(Boolean);
    return el("small", `${name} · ${planNames.join(" / ") || "No plan assigned"}`, "trainer-hint");
  });
}

function inviteCard({ message, run }, home) {
  const section = panel("Coach invite code");
  const code = el("code", home.inviteCode, "trainer-code");
  const copy = btn("Copy code", () => run("Copying…", async () => {
    await navigator.clipboard.writeText(home.inviteCode);
    message("Invite code copied.");
  }, copy));
  section.append(code, copy, el("p", "Students enter this code in their Coaches pane."));
  return section;
}

function poseGenerationIndicator(name) {
  const element = el("div", undefined, "photo-generation");
  element.tabIndex = -1;
  element.hidden = true;
  const status = el("p", undefined, "photo-generation-status");
  status.setAttribute("role", "status");
  const steps = el("div", undefined, "photo-generation-steps");
  steps.setAttribute("role", "progressbar");
  steps.setAttribute("aria-label", name + " photo generation");
  steps.append(el("span", "Queued"), el("span", "Creating"), el("span", "Ready"));
  element.append(status, steps);

  return { element, show(stage, error) {
    const text = error ?? { queued: "Waiting to start", creating: "Creating your photo…", ready: "Photo ready" }[stage];
    element.hidden = false;
    element.dataset.stage = stage;
    steps.hidden = stage === "failed";
    if (stage === "creating") steps.removeAttribute("aria-valuenow");
    else steps.setAttribute("aria-valuenow", stage === "ready" ? "100" : "0");
    steps.setAttribute("aria-valuetext", text);
    status.textContent = text;
  } };
}

function coachNameCard(profile) {
  const card = panel("Coach profile");
  const form = el("form", undefined, "trainer-form");
  const input = field(profile.name, { type: "text", required: true, maxLength: 80, autocomplete: "name" });
  const intro = el("textarea");
  intro.rows = 4;
  intro.maxLength = COACH_INTRODUCTION_LIMIT;
  intro.value = profile.introduction ?? "";
  intro.setAttribute("aria-describedby", "coach-introduction-count");
  const count = el("span", "", "trainer-hint");
  count.id = "coach-introduction-count";
  const updateCount = () => {
    count.textContent = intro.value.length + " / " + COACH_INTRODUCTION_LIMIT + " characters";
  };
  intro.addEventListener("input", updateCount);
  updateCount();
  const introField = label("Self-introduction (optional)", intro);
  introField.append(count);
  const save = saveButton("Save coach profile");
  const notice = el("p", undefined, "trainer-hint");
  notice.setAttribute("role", "status");
  notice.hidden = true;
  const error = el("p", undefined, "account-error");
  error.setAttribute("role", "alert");
  error.hidden = true;
  const feedbackState = feedback(notice, error);
  form.addEventListener("submit", event => {
    event.preventDefault();
    const draft = input.value;
    const introDraft = intro.value;
    feedbackState.run("Saving coach profile…", async () => {
      const { name, introduction } = await post("/api/trainer", {
        action: "save-profile-name", displayName: draft, introduction: introDraft,
      });
      profile.name = name;
      if (input.value === draft) input.value = name;
      profile.introduction = introduction;
      if (intro.value === introDraft) intro.value = introduction;
      updateCount();
      feedbackState.message("Coach profile saved.");
    }, save);
  });
  form.append(label("Coach display name", input), introField, save, notice, error);
  card.append(el("p", "Students see your name and introduction when they enter your invite code."), form);
  return card;
}

function profilePage(screen, home, nameCard, generationStates = new Map(), focusSlot) {
  const { content, message, run } = screen;
  if (!content.isConnected) return;
  const profile = home.profile;
  let mediaBusy = false;
  const setUrl = (slot, url) => {
    const saved = Boolean(url);
    if (profile.files) profile.files[slot] = { exists: saved, url };
    if (slot === "cv") profile.cv = url;
    else if (slot === "reference") profile.reference = url;
    else if (slot === "profile-1") profile.photos[0] = url;
    else profile.poses[slot].url = url;
  };

  async function runMedia(label, task) {
    if (mediaBusy) return;
    mediaBusy = true;
    const controls = [profileCard, progress].flatMap(panel =>
      [...panel.querySelectorAll("button:not(:disabled), input[type=file]:not(:disabled)")]);
    controls.forEach(control => { control.disabled = true; });
    try {
      await run(label, task);
    } finally {
      mediaBusy = false;
      controls.forEach(control => { control.disabled = false; });
    }
  }

  function photoPreview(title, url) {
    const image = el("img");
    image.src = url;
    image.alt = title;
    return image;
  }

  function deleteControl(slot, title, buttonLabel) {
    const dialog = el("dialog", undefined, "account-dialog");
    const heading = el("h2", `${buttonLabel}?`);
    heading.id = `delete-coach-file-${slot}`;
    dialog.setAttribute("aria-labelledby", heading.id);
    const failure = el("p", undefined, "diet-error");
    failure.setAttribute("role", "alert");
    failure.hidden = true;
    const cancel = btn("Cancel", () => dialog.close());
    cancel.autofocus = true;
    const confirm = btn("Delete", () => runMedia("", async () => {
      failure.hidden = true;
      confirm.textContent = "Deleting…";
      try {
        await changeCoachMedia(profile.id, slot, "DELETE");
      } catch (error) {
        failure.textContent = error instanceof TypeError ? "Couldn’t connect. Please try again." : error.message;
        failure.hidden = false;
        return;
      } finally {
        confirm.textContent = "Delete";
      }
      dialog.close();
      setUrl(slot, null);
      profilePage(screen, home, nameCard);
      content.querySelector(`#coach-file-${slot}`)?.focus();
      message(slot === "cv" ? "CV deleted." : "Photo deleted.");
    }), "button");
    const actions = el("div", undefined, "diet-reset-actions");
    actions.append(cancel, confirm);
    dialog.append(heading, el("p", `Permanently delete the file saved for “${title}”?`), failure, actions);
    dialog.addEventListener("cancel", event => { if (mediaBusy) event.preventDefault(); });
    const button = btn(buttonLabel, () => {
      failure.hidden = true;
      dialog.showModal();
    });
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-label", `${buttonLabel} · ${title}`);
    return [button, dialog];
  }

  function uploadControl(slot, title, url, extra, showingFile = true) {
    const card = el("article", undefined, "trainer-photo-card");
    card.append(el("h3", title));
    if (url && slot !== "cv") card.append(photoPreview(title, url));
    else if (url) card.append(link("Download CV", url));
    const picker = field("", { type: "file", accept: slot === "cv" ? "application/pdf,.pdf" : "image/jpeg,image/png,image/webp" });
    picker.id = `coach-file-${slot}`;
    picker.setAttribute("aria-label", "Upload " + title.toLowerCase());
    picker.addEventListener("change", () => {
      if (!picker.files[0]) return;
      const file = picker.files[0];
      runMedia("Uploading…", async () => {
        const { url } = await changeCoachMedia(profile.id, slot, "POST", file);
        setUrl(slot, url);
        if (slot === "reference") profile.referenceSlot = slot;
        profilePage(screen, home, nameCard);
        message("Upload saved.");
      });
    });
    const controls = el("div", undefined, "trainer-row-actions");
    if (showingFile && profile.files?.[slot]?.failed) {
      const reasons = {
        missing: "This file is no longer in storage. Upload a replacement.",
        permission: "Storage denied access to this file.",
        invalid: "This file isn’t a supported photo or PDF. Upload a replacement.",
        timeout: "Storage did not respond in time for this file.",
      };
      const file = profile.files[slot];
      card.append(el("p", reasons[file.reason] ?? (file.exists
        ? "File is saved, but the preview could not load."
        : "Couldn’t check whether a file is saved."), "trainer-hint"));
    }
    if (url || profile.files?.[slot]?.exists) {
      const buttonLabel = slot === "cv" ? "Delete CV" : showingFile ? "Delete photo" : "Delete separate photo";
      controls.append(...deleteControl(slot, title, buttonLabel));
    }
    if (extra) controls.append(extra);
    card.append(picker, controls);
    return card;
  }

  const profileCard = panel("Profile photo and CV");
  const profileFiles = el("div", undefined, "trainer-profile-grid");
  profileFiles.append(uploadControl("profile-1", "Main profile photo", profile.photos[0]), uploadControl("cv", "CV", profile.cv));
  profileCard.append(el("p", "Your main photo and CV appear when someone enters your invite code. Upload a JPG, PNG, or WebP photo and a PDF CV."),
    profileFiles);

  const progress = panel("Progress photos");
  progress.append(el("p", "You can generate each pose once using a reference photo. For a replacement, copy the prompt in that pose’s card, generate the photo yourself, then upload it here."));
  const poses = Object.entries(profile.poses);
  const canGenerate = (slot, pose) => !pose.url && !pose.generationUsed &&
    (!profile.files || profile.files[slot]?.exists === false);
  const missing = poses.filter(([slot, pose]) => canGenerate(slot, pose));
  const useProfilePhoto = profile.referenceSlot === "profile-1";
  const profilePhotoSaved = Boolean(profile.photos[0] || profile.files?.["profile-1"]?.exists);
  const separatePhotoSaved = Boolean(profile.reference || profile.files?.reference?.exists);
  const referenceAvailable = useProfilePhoto ? profilePhotoSaved : separatePhotoSaved;
  const ready = el("p", undefined, "trainer-hint");
  const indicators = new Map();

  function updateReady() {
    const count = poses.filter(([, pose]) => pose.url).length;
    ready.textContent = `${count} of ${poses.length} photos ready`;
  }
  updateReady();

  function generatePhotos(entries) {
    return runMedia("", async () => {
      for (const [slot] of entries) indicators.get(slot).show("queued");
      const firstSlot = entries[0][0];
      indicators.get(firstSlot).element.scrollIntoView({ block: "nearest" });
      for (const [slot, pose] of entries) {
        const indicator = indicators.get(slot);
        indicator.show("creating");
        try {
          const generated = await changeCoachMedia(profile.id, slot, "POST", undefined, true);
          setUrl(slot, generated.url);
          if (!generated.url && profile.files) profile.files[slot] = { exists: true, url: null, failed: true };
          pose.generationUsed = true;
          generationStates.set(slot, ["ready"]);
          indicator.show("ready");
          if (generated.url) indicator.element.after(photoPreview(pose.name, generated.url));
          updateReady();
        } catch (error) {
          const reason = error instanceof TypeError ? "Couldn’t connect. Please try again." : error.message;
          generationStates.set(slot, ["failed", reason]);
          profilePage(screen, home, nameCard, generationStates, slot);
          return;
        }
      }
      profilePage(screen, home, nameCard, generationStates, firstSlot);
    });
  }

  const grid = el("div", undefined, "trainer-profile-grid");
  const generation = uploadControl("reference", "Reference photo for generation", useProfilePhoto ? null : profile.reference,
    undefined, !useProfilePhoto);
  const referenceChoice = el("div", undefined, "trainer-row-actions");
  const chooseReference = slot => runMedia("Saving reference…", async () => {
    await changeCoachReference(profile.id, slot);
    profile.referenceSlot = slot;
    profilePage(screen, home, nameCard);
    message("Reference photo saved.");
  });
  if (useProfilePhoto) {
    referenceChoice.append(el("p", profilePhotoSaved ? "Using your main profile photo." : "Upload a main profile photo to use it here.", "trainer-hint"));
    if (separatePhotoSaved) referenceChoice.append(btn("Use saved separate photo", () => chooseReference("reference")));
  } else {
    const adopt = btn("Use main profile photo", () => chooseReference("profile-1"));
    adopt.disabled = !profilePhotoSaved;
    referenceChoice.append(adopt);
  }
  const referencePicker = generation.querySelector("input[type=file]");
  referencePicker.setAttribute("aria-label", "Upload a separate reference photo");
  referencePicker.before(referenceChoice, el("p", "Or upload a separate reference photo.", "trainer-hint"));
  if (home.generationAvailable && missing.length === poses.length) {
    const generateAll = btn("Generate photo set", () => generatePhotos(poses), "button");
    generateAll.disabled = !referenceAvailable;
    generation.append(generateAll);
  }
  if (!home.generationAvailable) {
    generation.append(el("p", "Automatic generation is unavailable. You can upload each progress photo below.", "trainer-hint"));
  }
  for (const [slot, pose] of poses) {
    const generate = home.generationAvailable && referenceAvailable && canGenerate(slot, pose)
      ? btn("Generate", () => generatePhotos([[slot, pose]]))
      : null;
    const card = uploadControl(slot, pose.name, pose.url, generate);
    const indicator = poseGenerationIndicator(pose.name);
    const state = generationStates.get(slot);
    if (state) indicator.show(...state);
    indicators.set(slot, indicator);
    card.firstElementChild.after(indicator.element);
    if (pose.prompt) {
      const prompt = el("details", undefined, "trainer-photo-prompt");
      const promptLabel = pose.url || pose.generationUsed ? "Prompt for a replacement photo" : "Prompt for self-generation";
      const copy = btn("Copy prompt", () => run("Copying…", async () => {
        await navigator.clipboard.writeText(pose.prompt);
        message("Prompt copied.");
      }, copy));
      prompt.append(el("summary", promptLabel),
        el("p", "Use this prompt and your reference photo in an image generator, then upload the result here."),
        el("p", pose.prompt), copy);
      card.append(prompt);
    }
    grid.append(card);
  }
  progress.append(generation, ready, grid);
  const notices = [];
  if (Object.entries(profile.files ?? {}).some(([slot, file]) => !(useProfilePhoto && slot === "reference") && file.failed) ||
      profile.generationStatusUnavailable) {
    const retry = panel("Some profile files couldn’t load");
    const retryButton = btn("Retry loading files", () => showCoachProfile(screen, home, nameCard));
    retry.append(el("p", "You can still manage the files shown below.", "trainer-hint"), retryButton);
    notices.push(retry);
  }
  content.replaceChildren(nameCard, inviteCard(screen, home), ...notices, profileCard, progress);
  if (focusSlot) indicators.get(focusSlot).element.focus({ preventScroll: true });
}

function studentProgress(content, progress, week, student) {
  if (content.isConnected) document.querySelector("#main").classList.add("progress-dashboard");
  const timeline = el("div");
  if (progress.maintaining) {
    const milestone = panel("All levels complete", "diet-panel maintenance-celebration");
    milestone.append(el("p", "This student is in Maintenance."));
    timeline.append(milestone);
  }
  weeklyProgress(timeline, week, { workoutCategoryInName: true, coachStudent: student })(progress);
  content.append(timeline);
}

function studentUnlinkControls(content, student, data) {
  const dialog = el("dialog", undefined, "account-dialog diet-reset-dialog");
  const title = el("h2", "Unlink " + (data.greetingName || data.username) + "?");
  title.id = "unlink-student-title";
  dialog.setAttribute("aria-labelledby", title.id);
  const status = el("p");
  status.setAttribute("role", "status");
  status.hidden = true;
  const error = el("p", undefined, "diet-error");
  error.setAttribute("role", "alert");
  error.hidden = true;
  const unlinkFeedback = feedback(status, error);
  const cancel = btn("Cancel", () => dialog.close());
  cancel.autofocus = true;
  const confirm = btn("Unlink student", async () => {
    cancel.disabled = true;
    try {
      await unlinkFeedback.run("Unlinking student…", async () => {
        await post("/api/trainer", { action: "disconnect-student", student, linkId: data.linkId });
        if (content.isConnected) location.replace("/coach?status=student-unlinked");
      }, confirm);
    } finally {
      cancel.disabled = false;
    }
  }, "button");
  dialog.addEventListener("cancel", event => { if (confirm.disabled) event.preventDefault(); });
  const actions = el("div", undefined, "diet-reset-actions");
  actions.append(cancel, confirm);
  dialog.append(title, el("p", "Your access to their progress ends immediately. They keep their history. Their previous Steady plan resumes next Monday if a coach plan is active."),
    actions, status, error);
  const trigger = btn("Unlink student", () => { unlinkFeedback.showError(); dialog.showModal(); });
  trigger.setAttribute("aria-haspopup", "dialog");
  return [trigger, dialog];
}

async function studentDetail(screen, student, tab) {
  const { content, dashboard, message, page } = screen;
  const selectedTab = tab === "diet" || tab === "exercise" ? tab : "progress";
  const suffix = new URLSearchParams({ student });
  if (selectedTab === "progress") suffix.set("view", "progress");
  const [data, plans] = await Promise.all([
    api("/api/trainer?" + suffix), selectedTab === "progress" ? [] : dashboard.plans(selectedTab),
  ]);
  if (content.isConnected) heading.textContent = data.greetingName || data.username;
  const nav = el("nav", undefined, "plan-tabs trainer-nav");
  nav.setAttribute("aria-label", "Student");
  for (const [text, target] of [["Progress", "progress"], ["Diet plan", "diet"], ["Exercise plan", "exercise"]]) {
    const item = link(text, studentUrl(student, target));
    if (selectedTab === target) item.setAttribute("aria-current", "page");
    nav.append(item);
  }
  const studentActions = el("div", undefined, "trainer-row-actions");
  studentActions.append(link("Back to coach dashboard", "/coach"), ...studentUnlinkControls(content, student, data));
  content.replaceChildren(studentActions);
  if (data.greetingName && data.greetingName !== data.username) content.append(el("p", "@" + data.username, "trainer-hint"));
  content.append(nav);
  if (selectedTab === "progress") {
    studentProgress(content, data.progress, page.searchParams.get("week"), student);
    return;
  }
  const draft = data[tab];
  const summary = panel(tab === "diet" ? "Diet plan" : "Exercise plan");
  if (draft.active) {
    summary.append(el("p", `Active plan · ${draft.active.name || "Coach plan"} · Since ${date(draft.active.week, fullDay)}`));
  }
  if (draft.effectiveWeek && draft.effectiveWeek > data.today) {
    summary.append(el("p", `Scheduled plan · ${draft.planName || "Coach plan"} · Starts ${date(draft.effectiveWeek, fullDay)}`));
  }
  if (!draft.effectiveWeek) summary.append(el("p", "No coach plan has been applied."));
  const nextMonday = date(data.firstMonday, fullDay);
  summary.append(el("p", `New plans and edits take effect ${nextMonday}.`, "trainer-hint"));
  if (!draft.active) summary.append(el("p", "Any active default plan for this track pauses when you apply a coach plan.", "trainer-hint"));

  const details = panel();
  details.hidden = true;
  const detailsTitle = el("h2");
  detailsTitle.tabIndex = -1;
  const levelsView = el("div");
  const closePlanView = () => { details.hidden = true; };
  const picker = studentPlanPicker(screen, tab, plans, draft, data.today, {
    close: closePlanView,
    view(plan) {
      detailsTitle.textContent = plan.name;
      levelsView.replaceChildren(planLevelsView(tab, plan.levels, dashboard.uid));
      details.hidden = false;
      detailsTitle.focus();
    },
    editorUrl: plan => studentPlanEditorUrl(tab, student, plan.libraryId),
    async apply(plan) {
      const result = await post("/api/trainer", { action: "apply-plan", student, track: tab,
        plan, revision: draft.revision, week: data.firstMonday });
      await studentDetail(screen, student, tab);
      message(`${result.planName || "Plan"} applied. It starts ${nextMonday}.`);
    },
  });
  const close = btn("Close plan view", () => {
    closePlanView();
    [...picker.querySelectorAll("button")].find(button => button.textContent === "View plan")?.focus();
  });
  details.append(detailsTitle, close, levelsView);
  summary.append(picker);
  content.append(summary, details);
}

function profileLoadingBar() {
  const bar = el("progress", undefined, "trainer-profile-loading");
  bar.setAttribute("aria-label", "Loading coach profile");
  return bar;
}

function showCoachProfile(screen, home, nameCard = coachNameCard(home.profile)) {
  const { content } = screen;
  const files = panel("Profile photos and CV");
  const notice = el("p", "Loading photos and CV…", "trainer-hint");
  notice.setAttribute("role", "status");
  const bar = profileLoadingBar();
  const retry = btn("Retry loading files", loadFiles);
  retry.hidden = true;
  files.append(notice, bar, retry);
  content.replaceChildren(nameCard, inviteCard(screen, home), files);

  async function loadFiles() {
    retry.hidden = true;
    bar.hidden = false;
    notice.textContent = "Loading photos and CV…";
    try {
      const media = await loadCoachProfileMedia(home.profile.id);
      profilePage(screen, { ...home, profile: { ...home.profile, ...media } }, nameCard);
    } catch {
      bar.hidden = true;
      notice.textContent = "Couldn’t load your profile files. You can still edit your profile and copy your invite code.";
      retry.hidden = false;
    }
  }

  void loadFiles();
}

async function renderDashboard(screen) {
  const { content, dashboard, page } = screen;
  const route = page.searchParams.get("tab");
  const student = page.searchParams.get("student");
  if (student) {
    nav.hidden = true;
    return studentDetail(screen, student, route);
  }
  const tab = ({ template: "diet-plans", "exercise-templates": "exercise-plans" })[route] ?? route;
  navigation([
    ["Students", "/coach", !["diet-plans", "exercise-plans", "profile", "messages"].includes(tab)],
    ["Diet plans", planListUrl("diet"), tab === "diet-plans"],
    ["Exercise plans", planListUrl("exercise"), tab === "exercise-plans"],
    ["Profile", "/coach?tab=profile", tab === "profile"],
    ["Messages", "/coach?tab=messages", tab === "messages"],
  ]);
  if (tab === "diet-plans" || tab === "exercise-plans") {
    return coachPlansPage(screen, tab === "diet-plans" ? "diet" : "exercise");
  }
  if (tab === "messages") {
    const { coachMessageComposer } = await loadDirectMessagesUI();
    return coachMessageComposer(content);
  }
  if (tab === "profile") {
    const bar = profileLoadingBar();
    content.append(bar);
    const identity = await dashboard.identity().finally(() => bar.remove());
    if (content.isConnected) showCoachProfile(screen, identity);
    return;
  }
  return studentList(screen);
}

export function startCoachDashboard(account) {
  const dashboard = coachDashboard(account);
  const signOut = document.querySelector("#trainer-sign-out");
  let current;

  function openPage() {
    const content = el("div", undefined, "trainer-screen");
    const notice = document.querySelector("#trainer-status");
    const error = document.querySelector("#trainer-error");
    const nextNotice = notice.cloneNode(false);
    const nextError = error.cloneNode(false);
    notice.replaceWith(nextNotice);
    error.replaceWith(nextError);
    outlet.replaceChildren(content);
    heading.textContent = "Coach dashboard";
    document.querySelector("#main").classList.remove("progress-dashboard");
    const screen = { content, dashboard, page: new URL(location.href), ...feedback(nextNotice, nextError) };
    current = screen;
    void screen.run("Loading…", () => renderDashboard(screen));
  }

  nav.addEventListener("click", event => {
    const anchor = event.target.closest("a[href]");
    if (!anchor || event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (anchor.href !== location.href) history.pushState(null, "", anchor.href);
    openPage();
  });
  window.addEventListener("popstate", openPage);
  signOut.addEventListener("click", () => current.run("Signing out…", async () => {
    await post("/api/account/sign-out", {});
    location.replace("/");
  }, signOut));
  openPage();
}
