import { coachCommentSection, currentCalorieComparison, draftPhoto, loadReportCoachComment, mealReviewPhotos, observeCalorieReview, readFullReportPhoto } from "/features/calorie_review/calorie_review_module.js?v=report-photo-route-1";
import { mealPhotoErrorCode, mealPhotoTimeout } from "../domain/meal_photo_error.js";
import { planCalendar } from "/features/programme/programme_module.js";
import { requestSteady } from "/utils/steady_request.js?v=pre-plan-review-1";

const meals = [
  ["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"], ["snacks", "Snacks"],
];
const mealLabels = Object.fromEntries(meals);
const dateFormat = new Intl.DateTimeFormat("en-MY", {
  weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});
const kcalFormat = new Intl.NumberFormat("en-MY");
const formatDate = day => dateFormat.format(new Date(day + "T00:00:00Z"));
export const kcal = value => kcalFormat.format(value) + " kcal";

const outcomes = {
  below: "Estimated calorie deficit",
  above: "Estimated calorie surplus",
  near: "At estimated maintenance",
};
const ratings = { good: "Good", medium: "Medium", bad: "Bad" };
const ratingExplanations = {
  good: "This rating reflects a varied, balanced mix of foods across the meals reviewed.",
  medium: "This rating reflects some balanced choices, with room for more variety across the meals reviewed.",
  bad: "This rating reflects very limited variety or balance across the meals reviewed.",
};
export const comparisonLabel = status => outcomes[status] ?? "";
const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
const photoOrSizeCaveat = /\b(?:uncertain\w*|unclear|unknown|portions?|(?:serving|food) sizes?|limited (?:evidence|visibility|information)|(?:cannot|can’t|can't|hard to|difficult to) (?:see|tell|judge|know|determine|estimate))\b/i;

function element(tag, text, properties = {}) {
  return Object.assign(document.createElement(tag), text === undefined ? properties : { ...properties, textContent: text });
}

function reviewComment(text) {
  return [...sentences.segment(text ?? "")].map(({ segment }) => segment)
    .filter(sentence => !photoOrSizeCaveat.test(sentence)).join(" ").replace(/\s+/g, " ").trim();
}

export function calorieReviewComments(estimate) {
  const comments = element("div", undefined, { className: "calorie-review-comments" });
  const calories = reviewComment(estimate.calorieComment);
  if (calories) {
    const section = element("section");
    section.append(element("h3", "Calorie comment"), element("p", calories));
    comments.append(section);
  }
  const rating = ratings[estimate.nutritionRating];
  const nutrition = reviewComment(estimate.nutritionComment) || ratingExplanations[estimate.nutritionRating];
  const suggestion = estimate.nutritionSuggestion?.trim() || (estimate.meals?.some(meal => !meal.skipped && !meal.invalid)
    ? "At your next meal, try including a vegetable, a protein source, and a whole grain or another high-fibre food." : "");
  if (rating || nutrition) {
    const section = element("section");
    section.append(element("h3", rating ? "Nutrition balance · " + rating : "Nutrition balance"));
    if (rating) section.append(element("h4", "Why this rating"));
    if (nutrition) section.append(element("p", nutrition));
    comments.append(section);
  }
  if (suggestion) {
    const section = element("section");
    section.append(element("h3", "Improvement suggestion"), element("p", suggestion));
    comments.append(section);
  }
  comments.hidden = !comments.childElementCount;
  return comments;
}

function button(text, action, className = "account-button") {
  const control = element("button", text, { type: "button", className });
  control.addEventListener("click", action);
  return control;
}

function labelled(text, input) {
  const label = element("label", text);
  label.htmlFor = input.id;
  const field = element("div");
  field.append(label, input);
  return field;
}

function select(id, choices, selected) {
  const field = element("select", undefined, { id, required: true });
  for (const [value, label] of choices) field.add(new Option(label, value, false, value === selected));
  return field;
}

function freshDraft() {
  return { day: "", legacyNote: "", revision: null, groups: meals.map(() => ({ ids: [], skipped: false })) };
}

async function optimizePhoto(url) {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    throw new Error("One photo couldn’t be opened. Replace it with a JPG, PNG or WebP photo.");
  }
  const ratio = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  try {
    for (const quality of [0.82, 0.64, 0.45]) {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= 600_000) return blob;
    }
    throw new Error("One photo is too large. Try cropping it or choosing another photo.");
  } finally {
    canvas.width = canvas.height = 1;
  }
}

async function requestReview(body, path = "/api/calorie-reviews") {
  const response = await requestSteady(path, body && {
    method: "POST",
    ...(body instanceof FormData ? { body } : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error ?? "Couldn’t open the calorie review."), { status: response.status });
  return data;
}

export function calorieReviewWizard({ isAdmin, openProgress, openDiet, onReviewChange, onSavingChange }) {
  const card = document.querySelector("#calorie-review-card");
  const open = card.querySelector("button");
  const progress = card.querySelector(".calorie-estimate-progress");
  const estimateError = card.querySelector('[role="alert"]');
  const dialog = document.querySelector("#calorie-review-dialog");
  const title = dialog.querySelector("h2");
  const content = dialog.querySelector(".calorie-fields");
  const error = dialog.querySelector('[role="alert"]');
  const status = dialog.querySelector('[role="status"]');
  const dialogProgress = dialog.querySelector(".calorie-dialog-progress");
  const close = dialog.querySelector(".account-close");
  const backgroundStatus = document.querySelector("#meal-saving");
  const backgroundLabel = document.querySelector("#meal-saving-label");
  const mealErrors = [document.querySelector("#meal-save-error"), document.querySelector("#calorie-meal-save-error")];
  const retryMeals = [document.querySelector("#retry-meal-saves"), document.querySelector("#calorie-retry-meal-saves")];
  const photoPreviews = new Map();
  const pendingMeals = new Map();
  const failedMeals = new Map();
  let mealQueue = Promise.resolve();
  let draftNeedsReload = false;
  let step = "date";
  let draft = freshDraft();
  let info;
  let review;
  let cardReview;
  let watchedWeek;
  let stopWatching;
  let submittingWeek;
  let pending = false;
  let fromProgress = false;
  let busy = false;
  let leaveMeal;
  let coachLinked = false;
  let coachComment;

  function updateCoachComment() {
    if (!dialog.open || !coachComment || !content.contains(coachComment.container)) return;
    const { container, week } = coachComment;
    container.hidden = !coachLinked;
    if (!coachLinked) container.replaceChildren();
    else if (!container.firstChild) {
      container.append(coachCommentSection({ load: () => loadReportCoachComment(week) }));
    }
  }

  function showError(text = "") {
    error.textContent = text;
    error.hidden = !text;
  }

  function showMealSaveFeedback() {
    const count = pendingMeals.size;
    const text = count > 1 ? "Saving meal changes…" : pendingMeals.values().next().value?.label ?? "";
    backgroundLabel.textContent = text;
    backgroundStatus.hidden = !count || dialog.open;
    if (!busy) {
      status.textContent = text;
      status.hidden = !count;
      dialogProgress.hidden = !count;
    }
    const failures = [...failedMeals.values()];
    for (const notice of mealErrors) {
      notice.textContent = failures.map(entry => entry.error).join(" ");
      notice.hidden = !failures.length;
    }
    for (const retry of retryMeals) retry.hidden = !failures.some(entry => entry.retryable);
    onSavingChange();
  }

  function refreshMealControls(index, unskipped = false) {
    if (!dialog.open || busy) return;
    if (step === "overview" && content.querySelector(".calorie-summary")) updateOverview();
    const note = content.querySelector("#calorie-meal-note");
    if (step !== index || !note) return;
    if (unskipped) {
      // Keep the enabled photo picker in place if the member is choosing a file.
      note.disabled = false;
      content.querySelector(".calorie-skip input").disabled = false;
    } else mealPage(index, true);
  }

  function queueMealSave(index, change) {
    const previous = pendingMeals.get(index);
    if (previous && !previous.unskipping) return;
    failedMeals.delete(index);
    pendingMeals.set(index, change);
    showMealSaveFeedback();
    refreshMealControls(index);

    async function save() {
      try {
        if (draftNeedsReload || change.week !== draft.week || change.day !== draft.day ||
            change.week !== planCalendar(new Date()).monday) {
          throw Object.assign(new Error("Reopen the review to see the latest meals."), { status: 409 });
        }
        await change.save();
      } catch (problem) {
        draftNeedsReload ||= problem.status === 409;
        if (pendingMeals.get(index) === change) {
          const detail = problem instanceof TypeError ? "Couldn’t connect. Try again." : problem.message || "Try again.";
          failedMeals.set(index, { ...change, retryable: problem.status !== 409,
            error: `${meals[index][1]} couldn’t save. ${detail}` });
        }
      }
      if (pendingMeals.get(index) !== change) return;
      pendingMeals.delete(index);
      showMealSaveFeedback();
      refreshMealControls(index, change.unskipping && !failedMeals.has(index) && !draftNeedsReload);
      if (draftNeedsReload && !pendingMeals.size && dialog.open && !busy &&
          (content.querySelector(".calorie-summary") || content.querySelector("#calorie-meal-note"))) loadReview();
    }
    mealQueue = mealQueue.then(save, save);
  }

  for (const retry of retryMeals) retry.addEventListener("click", () => {
    for (const [index, entry] of failedMeals) {
      if (entry.retryable) queueMealSave(index, entry);
    }
  });

  function useDraft(saved) {
    const retained = new Set(saved ? Object.values(saved.meals).flatMap(meal => meal.ids) : []);
    for (const [id, url] of photoPreviews) {
      if (retained.has(id)) continue;
      URL.revokeObjectURL(url);
      photoPreviews.delete(id);
    }
    draft = saved ? {
      week: saved.week, day: saved.day, legacyNote: saved.note ?? "", revision: saved.revision,
      groups: meals.map(([meal]) => saved.meals[meal]),
    } : freshDraft();
  }

  function updateOpenButton() {
    const estimating = pending || Boolean(submittingWeek);
    const progressFocused = document.activeElement === progress;
    open.hidden = estimating;
    progress.hidden = !estimating;
    open.textContent = cardReview?.estimate ? "View review results"
      : draft.revision ? "Continue food review" : "Open calorie review";
    if (!estimating && progressFocused && !card.hidden) open.focus({ preventScroll: true });
  }

  function showEstimateError(message = "") {
    estimateError.textContent = message;
    estimateError.hidden = !message;
  }

  function watchCurrentWeek() {
    const week = planCalendar(new Date()).monday;
    if (week === watchedWeek) return;
    stopWatching?.();
    watchedWeek = week;
    cardReview = undefined;
    pending = false;
    showEstimateError();
    updateOpenButton();
    const failed = () => {
      if (watchedWeek !== week) return;
      stopWatching?.();
      stopWatching = undefined;
      watchedWeek = undefined;
      pending = false;
      updateOpenButton();
    };
    observeCalorieReview(week, ({ review: saved, pending: working, error: problem }) => {
      if (watchedWeek !== week) return;
      if (pending && saved?.estimateId && saved.estimateId !== cardReview?.estimateId) onReviewChange();
      cardReview = saved;
      pending = working === true;
      showEstimateError(problem);
      updateOpenButton();
    }, failed).then(stop => {
      if (watchedWeek === week) stopWatching = stop;
      else stop();
    }, failed);
  }

  async function persistDraft(changes = {}, photos = []) {
    const changeset = { ...draft, ...changes };
    const form = new FormData();
    form.append("draft", JSON.stringify({
      day: changeset.day, note: changeset.legacyNote, revision: draft.revision,
      meals: Object.fromEntries(meals.map(([meal], index) => [meal, changeset.groups[index]])),
    }));
    for (const [meal, image] of photos) form.append(meal, image, meal + ".jpg");
    const { draft: saved } = await requestReview(form, "/api/calorie-reviews/draft");
    useDraft(saved);
    updateOpenButton();
  }

  function reloadAfterConflict() {
    queueMicrotask(loadReview);
  }

  function transition(heading, ...nodes) {
    leaveMeal = undefined;
    title.textContent = heading;
    showError();
    content.replaceChildren(...nodes);
    dialog.scrollTop = 0;
    title.focus({ preventScroll: true });
  }

  function actions(...controls) {
    const row = element("div", undefined, { className: "calorie-actions" });
    row.append(...controls);
    return row;
  }

  function next(label, action) {
    return button(label, action, "button");
  }

  async function run(label, task, { recover, showProgress = false } = {}) {
    if (busy) return;
    busy = true;
    showError();
    status.textContent = label;
    status.hidden = false;
    dialogProgress.hidden = !showProgress;
    if (showProgress) dialogProgress.scrollIntoView({ block: "nearest" });
    content.inert = true;
    close.disabled = true;
    try {
      await task();
    } catch (problem) {
      if (recover && problem.status === 409) {
        recover();
      } else {
        showError(problem instanceof TypeError ? "Couldn’t connect. Please try again." : problem.message);
      }
    } finally {
      busy = false;
      content.inert = false;
      status.hidden = true;
      dialogProgress.hidden = true;
      close.disabled = false;
      showMealSaveFeedback();
    }
  }

  async function withPhotoLoadTimeout(load) {
    let timeout;
    const controller = new AbortController();
    try {
      return await Promise.race([load(controller.signal), new Promise((_, reject) => {
        timeout = setTimeout(() => {
          reject(Object.assign(new Error("Photo load timed out."), { code: mealPhotoTimeout }));
          controller.abort();
        }, 12_000);
      })]);
    } finally {
      clearTimeout(timeout);
    }
  }

  function datePage() {
    step = "date";
    const day = select("calorie-day", info.days.map(day => [day, formatDate(day)]), draft.day || info.days.at(-1));
    transition("Choose a day",
      element("p", "Pick a day from this week. You can save photos as you go and estimate your calories when the day is complete."),
      labelled("Day reviewed", day), actions(
        ...(draft.revision ? [button("Back", overviewPage)] : []),
        next("Continue to meals", () => run("Saving review day…", async () => {
          const changed = day.value !== draft.day;
          await persistDraft({ day: day.value });
          if (changed) failedMeals.clear();
          overviewPage();
        }, { recover: reloadAfterConflict }))));
  }

  function photoPreview(id, week, label) {
    const image = element("img", undefined, { alt: label, hidden: true });
    const placeholder = element("p", "Loading photo…", { className: "calorie-preview-placeholder" });
    const retry = button("Retry preview", loadPhoto);
    retry.hidden = true;
    retry.setAttribute("aria-label", "Retry preview for " + label);

    async function loadPhoto() {
      placeholder.textContent = "Loading photo…";
      retry.hidden = true;
      let url = photoPreviews.get(id);
      try {
        if (!url) {
          const blob = await withPhotoLoadTimeout(() => draftPhoto(id, week));
          if (!image.isConnected || !dialog.open) return;
          url = URL.createObjectURL(blob);
          photoPreviews.set(id, url);
        }
        image.src = url;
        await image.decode();
        if (!image.isConnected || !dialog.open) return;
        image.hidden = false;
        placeholder.hidden = true;
      } catch {
        if (!image.isConnected || !dialog.open) return;
        if (url && photoPreviews.get(id) === url) {
          URL.revokeObjectURL(url);
          photoPreviews.delete(id);
        }
        placeholder.textContent = "Preview unavailable";
        retry.hidden = false;
      }
    }

    queueMicrotask(loadPhoto);
    return [image, placeholder, retry];
  }

  function mealPage(index, preserveHeading) {
    step = index;
    const [meal, name] = meals[index];
    const group = draft.groups[index];
    const saving = pendingMeals.get(index);
    const editable = !saving && !draftNeedsReload;
    const isSkipped = saving?.skipped ?? group.skipped;
    const canPickPhoto = !draftNeedsReload && (!saving || saving.unskipping) && !isSkipped;
    if (!preserveHeading) transition(name);
    else content.replaceChildren();

    const startingNote = saving?.note ?? failedMeals.get(index)?.note ?? group.note ?? "";
    const note = element("textarea", undefined, {
      id: "calorie-meal-note", maxLength: 900, rows: 3, value: startingNote, disabled: !editable,
      placeholder: "Portions, ingredients or drinks for this meal",
    });
    const saveGroup = (updated, { files = [], done } = {}) => {
      const removing = updated.ids.length < group.ids.length;
      const label = removing ? "Removing photo…" : files.length ? "Uploading photos…" : "Saving " + meal + "…";
      const mealNote = note.value.trim();
      queueMealSave(index, {
        label, week: draft.week, day: draft.day, note: mealNote, skipped: updated.skipped,
        async save() {
          const photos = [];
          for (const file of files) {
            const url = URL.createObjectURL(file);
            try {
              photos.push([meal, await optimizePhoto(url)]);
            } finally {
              URL.revokeObjectURL(url);
            }
          }
          const groups = draft.groups.with(index, { ...updated, note: mealNote });
          await persistDraft({ groups }, photos);
          if (!dialog.open) return;
          // The saved IDs follow the order in which the optimized photos were uploaded.
          const added = draft.groups[index].ids.slice(updated.ids.length);
          for (const [position, id] of added.entries()) {
            photoPreviews.set(id, URL.createObjectURL(photos[position][1]));
          }
        },
      });
      done?.();
    };

    const picker = element("input", undefined, {
      id: "calorie-photos", type: "file", accept: "image/jpeg,image/png,image/webp", multiple: true,
      disabled: !canPickPhoto || group.ids.length >= 3,
    });
    picker.addEventListener("change", () => {
      const files = [...picker.files];
      picker.value = "";
      if (!files.length) return;
      if (group.ids.length + files.length > 3) return showError("You can add up to three photos here.");
      if (files.some(file => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 24_000_000)) {
        return showError("Choose JPG, PNG or WebP photos under 24 MB each.");
      }
      saveGroup({ ...group, skipped: false }, { files });
    });

    const list = element("ul", undefined, { className: "calorie-photo-list" });
    group.ids.forEach((id, photoIndex) => {
      const item = element("li");
      const remove = button("Remove", () => saveGroup({ ...group, ids: group.ids.filter(photo => photo !== id) }));
      remove.disabled = !editable;
      remove.setAttribute("aria-label", "Remove " + meal + " photo " + (photoIndex + 1));
      remove.dataset.removePhoto = "";
      item.append(...photoPreview(id, draft.week, name + " photo " + (photoIndex + 1)), remove);
      list.append(item);
    });
    const skipped = element("input", undefined, {
      type: "checkbox", checked: isSkipped, disabled: !editable || Boolean(group.ids.length),
    });
    const skipLabel = element("label", undefined, { className: "calorie-skip" });
    skipLabel.append(skipped, meal === "snacks" ? "No snacks or extra drinks" : "I skipped this meal");
    skipped.addEventListener("change", () => {
      const checked = skipped.checked;
      const mealNote = note.value.trim();
      queueMealSave(index, {
        label: "Saving " + meal + "…", week: draft.week, day: draft.day, note: mealNote,
        skipped: checked, unskipping: !checked,
        async save() {
          const { draft: saved } = await requestReview({ action: "skip-meal", meal, skipped: checked,
            note: mealNote, revision: draft.revision });
          useDraft(saved);
          updateOpenButton();
        },
      });
      overviewPage();
    });
    leaveMeal = done => {
      if (!note.disabled && note.value.trim() !== startingNote) saveGroup({ ...group, skipped: isSkipped }, { done });
      else done();
    };
    content.append(element("p", "Photos upload and save when you add them. You can add up to three.", { className: "field-hint" }),
      labelled("Add " + meal + " photos", picker), list, skipLabel,
      labelled(name + " note (optional)", note),
      actions(button("Save and back to meals", () => leaveMeal(overviewPage))));
  }

  function moveLegacyNote() {
    const section = element("details");
    const choice = select("calorie-old-note-meal", [["", "Choose a meal"], ...meals], "");
    const form = element("form");
    const move = element("button", "Move note", { type: "submit", className: "account-button" });
    move.dataset.draftFinalize = "";
    form.append(labelled("Move this note to", choice), actions(move));
    form.addEventListener("submit", event => {
      event.preventDefault();
      const index = meals.findIndex(([meal]) => meal === choice.value);
      const group = draft.groups[index];
      if (!group) return;
      const note = [group.note, draft.legacyNote].filter(Boolean).join("\n");
      if (note.length > 900) return showError("Shorten the saved meal note before moving this note there.");
      run("Moving your note…", async () => {
        await persistDraft({ legacyNote: "", groups: draft.groups.with(index, { ...group, note }) });
        overviewPage();
      }, { recover: reloadAfterConflict });
    });
    section.append(element("summary", "Move a note from your previous draft"), element("p", draft.legacyNote), form);
    return section;
  }

  function updateOverview() {
    content.querySelectorAll(".calorie-summary li span").forEach((status, index) => {
      const group = draft.groups[index];
      const count = group.ids.length;
      const description = pendingMeals.has(index) ? "Saving…" : failedMeals.has(index) ? "Save failed"
        : group.skipped ? "Skipped" : count ? count + (count === 1 ? " photo saved" : " photos saved") : "To add";
      status.textContent = description + (group.note ? " · Note saved" : "");
    });
    content.querySelectorAll("[data-draft-finalize]").forEach(control => {
      control.disabled = pendingMeals.size > 0 || draftNeedsReload;
    });
  }

  function overviewPage() {
    step = "overview";
    const list = element("ul", undefined, { className: "calorie-summary" });
    meals.forEach(([, name], index) => {
      const line = element("li");
      const open = button(name, () => mealPage(index));
      line.append(open, element("span"));
      list.append(line);
    });
    const estimate = next("Estimate daily calorie intake", () => {
      const missing = draft.groups.some(group => !group.skipped && !group.ids.length);
      const hasPhotos = draft.groups.some(group => group.ids.length);
      if (missing || !hasPhotos) return showError("Add at least one photo and mark any meal without photos as skipped.");
      submitEstimate();
    });
    const changeDay = button("Change day", datePage);
    estimate.dataset.draftFinalize = changeDay.dataset.draftFinalize = "";
    transition("Your food review", element("p", formatDate(draft.day)), list,
      ...(draft.legacyNote ? [moveLegacyNote()] : []),
      actions(changeDay),
      element("p", "Your photos and meal notes are sent for analysis when you estimate your intake. The result is saved in Progress.", { className: "field-hint" }),
      actions(estimate));
    updateOverview();
  }

  async function submitEstimate() {
    if (submittingWeek || pending || pendingMeals.size || draftNeedsReload) return;
    const week = planCalendar(new Date()).monday;
    submittingWeek = week;
    showEstimateError();
    updateOpenButton();
    dialog.close();
    progress.scrollIntoView({ block: "nearest" });
    progress.focus({ preventScroll: true });
    try {
      const { review: saved } = await requestReview({ action: "estimate", revision: draft.revision });
      if (week !== planCalendar(new Date()).monday) return;
      if (saved?.estimateId !== cardReview?.estimateId) onReviewChange();
      cardReview = saved;
      pending = false;
      useDraft(null);
      failedMeals.clear();
      showMealSaveFeedback();
    } catch (problem) {
      if (week === planCalendar(new Date()).monday && !cardReview) {
        showEstimateError(problem instanceof TypeError ? "Couldn’t connect. Please try again." : problem.message);
      }
    } finally {
      submittingWeek = undefined;
      updateOpenButton();
    }
  }

  function intakeSummary() {
    const summary = element("div", undefined, { className: "calorie-total" });
    const { calories, coverage } = review.estimate;
    if (coverage === "none") summary.append(element("strong", "No calorie estimate available"));
    else summary.append(element("strong", kcal(calories)),
      element("span", coverage === "partial" ? "Estimated calories for valid meals only" : "Estimated daily calorie intake"));
    return summary;
  }

  function numberField(id, value, min, max, step) {
    return element("input", undefined, { id, type: "number", min, max, step, value: value ?? "" });
  }

  function profilePage(profile) {
    const form = element("form", undefined, { className: "calorie-profile" });
    const year = Number(review.day.slice(0, 4));
    const birthYear = numberField("calorie-birth-year", profile.birthYear, year - 120, year - 18, 1);
    const height = numberField("calorie-height", profile.height, 80, 260, 0.1);
    const weight = numberField("calorie-weight", profile.weight, 20, 600, 0.001);
    const sex = select("calorie-sex", [["", "Leave blank"], ["female", "Female"], ["male", "Male"]], profile.sex);
    const activity = select("calorie-activity", [["", "Leave blank"], ["low", "Low · mostly seated"],
      ["medium", "Medium · regular walking or exercise"], ["high", "High · very active days"]], profile.activity);
    sex.required = activity.required = false;
    const submit = element("button", "Compare calories", { className: "button", type: "submit" });
    const fields = [
      ["birthYear", "Year of birth", birthYear], ["height", "Height in cm", height], ["weight", "Weight in kg", weight],
      ["sex", "Sex used by the calorie formula", sex], ["activity", "Usual activity level", activity],
    ];
    form.addEventListener("submit", event => {
      event.preventDefault();
      const missing = fields.filter(([, , field]) => field.value === "");
      if (missing.length) {
        showError("Fill in the missing details to compare your calories. " + missing.map(([, label]) => label).join(", ") + ".");
        missing[0][2].focus();
        return;
      }
      const details = Object.fromEntries(fields.map(([key, , field]) =>
        [key, field.type === "number" ? field.valueAsNumber : field.value]));
      saveReview(details);
    });
    form.append(...fields.map(([, label, field]) => labelled(label, field)),
      actions(button("Back to report", resultPage), button("Save meal review", () => saveReview(null)), submit));
    transition("Compare your calories",
      element("p", "Fill in all five details for a comparison, or save your meal review now. Steady saves submitted details for next time."),
      element("p", "The comparison is for adults who aren’t pregnant or breastfeeding.", { className: "field-hint" }),
      form);
  }

  function saveReview(profile) {
    run(profile ? "Saving your comparison…" : "Saving your meal review…", async () => {
      ({ review } = await requestReview({ week: review.week, profile }));
      if (review.week === watchedWeek) cardReview = review;
      onReviewChange();
      if (profile) resultPage();
      else dialog.close();
    }, { showProgress: true });
  }

  function comparisonSection(comparison) {
    const section = element("section", undefined, { className: "calorie-total calorie-maintenance" });
    section.append(element("h3", "Estimated daily required calorie intake"),
      element("strong", kcal(comparison.maintenance)),
      element("p", comparisonLabel(comparison.status) + " · " + kcal(Math.abs(comparison.difference))));
    const projection = {
      below: "Weight loss if the deficit continues",
      above: "Weight gain if the surplus continues",
    }[comparison.status];
    if (projection) section.append(element("p", "Projection · " + projection));
    return section;
  }

  function showMealPhoto(label, preview, loadPhoto) {
    const viewer = element("dialog", undefined, { className: "account-dialog calorie-photo-viewer" });
    viewer.setAttribute("aria-label", label);
    const dismiss = button("×", () => viewer.close(), "account-close");
    dismiss.setAttribute("aria-label", "Close meal photo");
    const picture = element("img", undefined, { src: preview, alt: label });
    const message = element("p", undefined, { className: "field-hint", hidden: true });
    message.setAttribute("role", "status");
    const retry = button("Retry full photo", loadFullPhoto);
    retry.hidden = true;
    const loadBar = element("progress", undefined, { className: "calorie-dialog-progress", hidden: true });
    loadBar.setAttribute("aria-label", "Loading full photo");
    let fullUrl;

    async function loadFullPhoto() {
      message.textContent = "Loading full photo…";
      message.hidden = false;
      loadBar.hidden = false;
      retry.hidden = true;
      let candidate;
      let phase = "download";
      try {
        const file = await withPhotoLoadTimeout(loadPhoto);
        if (!viewer.open) return;
        phase = "decode";
        candidate = URL.createObjectURL(file);
        const image = new Image();
        image.src = candidate;
        await image.decode();
        if (!viewer.open) return;
        fullUrl = candidate;
        picture.src = fullUrl;
        message.hidden = true;
      } catch (error) {
        if (!viewer.open) return;
        message.textContent = `Showing the saved preview. Full photo unavailable (${mealPhotoErrorCode(error, phase)}).`;
        retry.hidden = false;
      } finally {
        loadBar.hidden = true;
        if (candidate && candidate !== fullUrl) URL.revokeObjectURL(candidate);
      }
    }

    viewer.append(dismiss, element("h2", label), picture, message, loadBar, retry);
    viewer.addEventListener("close", () => {
      if (fullUrl) URL.revokeObjectURL(fullUrl);
      viewer.remove();
    }, { once: true });
    document.body.append(viewer);
    viewer.showModal();
    if (loadPhoto) void loadFullPhoto();
  }

  function resultPage() {
    const { estimate, day, week, estimateId, hasMealPhotos } = review;
    const comparison = currentCalorieComparison(review.comparison);
    const thisWeek = week === planCalendar(new Date()).monday;
    const noona = document.body.dataset.coachTeam === "noona";
    const photo = element("img", undefined, {
      className: "calorie-report-coach", src: noona ? "/assets/noona-diet-ready.webp" : "/assets/steady-diet-coach-ready.webp",
      alt: noona ? "Noona diet coach" : "Oppa diet coach", width: 600, height: 400, decoding: "async",
    });
    const list = element("ul", undefined, { className: "calorie-results" });
    const mealRows = new Map();
    for (const meal of estimate.meals) {
      const line = element("li");
      const result = meal.skipped ? "Skipped" : meal.invalid ? "Invalid evaluation" : kcal(meal.calories);
      line.append(element("strong", mealLabels[meal.meal] + " · " + result, {
        className: meal.invalid ? "calorie-meal-invalid" : "",
      }));
      if (!meal.skipped) {
        line.append(element("small", meal.invalid ? "No usable food or drink was identified for this meal." : meal.description));
        mealRows.set(meal.meal, line);
      }
      if (meal.note) line.append(element("small", "Your note · " + meal.note));
      list.append(line);
    }
    const photos = element("div");
    const message = element("p", undefined, { className: "field-hint" });
    message.setAttribute("role", "status");
    const retry = button("Retry meal photos", loadPhotos);
    photos.append(message, retry);

    async function loadPhotos() {
      retry.hidden = true;
      message.textContent = "Loading meal photos…";
      try {
        const { meals: saved, originalIds } = await mealReviewPhotos(week, estimateId);
        if (!photos.isConnected || !dialog.open) return;
        for (const [meal, row] of mealRows) {
          const images = saved[meal];
          if (!images?.length) continue;
          const gallery = element("ul", undefined, { className: "calorie-photo-list calorie-report-photos" });
          for (const [index, image] of images.entries()) {
            const item = element("li");
            const label = `${mealLabels[meal]} photo ${index + 1}`;
            const preview = "data:image/webp;base64," + image;
            const loadPhoto = originalIds?.[meal]?.[index]
              ? signal => readFullReportPhoto({ week, estimateId, meal, index }, signal) : undefined;
            const open = button(undefined, () => showMealPhoto(label, preview, loadPhoto), "calorie-photo-open");
            open.setAttribute("aria-label", "View " + label);
            open.setAttribute("aria-haspopup", "dialog");
            open.append(element("img", undefined, { src: preview, alt: label, decoding: "async", loading: "lazy" }));
            item.append(open);
            gallery.append(item);
          }
          row.append(gallery);
        }
        photos.remove();
      } catch {
        message.textContent = "Couldn’t load the meal photos.";
        retry.hidden = false;
      }
    }
    const compare = button("Compare my calories", () => run("Loading your saved details…", async () => {
      const { profile } = await requestReview({ action: "profile", week: review.week });
      profilePage(profile);
    }, { showProgress: true }));
    const canDelete = isAdmin && thisWeek && !estimate.coverage;
    coachComment = { container: element("div", undefined, { hidden: true }), week };
    transition("Your food report", photo, element("p", formatDate(day), { className: "field-hint" }),
      intakeSummary(), ...(estimate.coverage ? [] : [comparison ? comparisonSection(comparison) : compare]),
      list, ...(hasMealPhotos ? [photos] : []),
      ...(estimate.coverage && thisWeek ? [element("p", "This week’s review is complete. You can run a new review next week.", { className: "field-hint" })] : []),
      calorieReviewComments(estimate), coachComment.container,
      actions(button("Done", () => dialog.close()),
        ...(fromProgress ? [] : [button("View Progress", () => { dialog.close(); openProgress(); })]),
        ...(canDelete ? [button("Delete review", confirmDelete)] : [])));
    updateCoachComment();
    if (hasMealPhotos) void loadPhotos();
  }

  function confirmDelete() {
    const { week, day, estimateId = null } = review;
    const remove = next("Delete review", () => run("Deleting your calorie review…", async () => {
      await requestReview({ action: "delete-review", week, estimateId });
      onReviewChange();
      review = cardReview = undefined;
      pending = false;
      useDraft(null);
      step = "date";
      showEstimateError();
      updateOpenButton();
      dialog.close();
      if (fromProgress) openDiet();
    }));
    transition("Delete this calorie review?",
      element("p", "The saved report, its meal photos and its comparison for " + formatDate(day) +
        " will be removed. Add meal photos again to create a new estimate for this week."),
      actions(button("Cancel", resultPage), remove));
  }

  function openReport(week) {
    if (dialog.open) return;
    fromProgress = true;
    transition("Your food report");
    dialog.showModal();
    run("Opening your report…", async () => {
      ({ review } = await requestReview({ action: "report", week }));
      resultPage();
    });
  }

  function loadReview() {
    if (pendingMeals.size) return overviewPage();
    run("Opening your review…", async () => {
      const data = await requestReview({ action: "open-review" });
      if (info && info.days[0] !== data.days[0]) step = "date";
      info = data;
      review = data.review;
      draftNeedsReload = false;
      if (data.draft?.week !== draft.week || data.draft?.day !== draft.day) failedMeals.clear();
      useDraft(data.draft);
      if (review) cardReview = review;
      if (!cardReview) pending = data.pending;
      updateOpenButton();
      if (review) resultPage();
      else if (data.pending) {
        dialog.close();
        progress.focus({ preventScroll: true });
      } else if (!data.available) transition("Calorie review unavailable",
        element("p", "Photo estimates are temporarily unavailable."), actions(button("Try again", loadReview)));
      else if (draft.revision && typeof step === "number") mealPage(step);
      else if (draft.revision) overviewPage();
      else datePage();
    });
  }

  open.addEventListener("click", () => {
    fromProgress = false;
    if (cardReview?.estimate) {
      review = cardReview;
      dialog.showModal();
      resultPage();
    } else {
      transition("Weekly calorie review");
      dialog.showModal();
      loadReview();
    }
    showMealSaveFeedback();
  });
  function exitReview() {
    if (busy) return;
    if (leaveMeal) leaveMeal(() => dialog.close());
    else dialog.close();
  }

  close.addEventListener("click", exitReview);
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    for (const url of photoPreviews.values()) URL.revokeObjectURL(url);
    photoPreviews.clear();
    showMealSaveFeedback();
  });
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    exitReview();
  });
  return {
    hasPendingSaves: () => pendingMeals.size > 0,
    show(diet) {
      card.hidden = !diet;
      if (diet) watchCurrentWeek();
    },
    openReport,
    setCoachLinked(linked) {
      coachLinked = linked === true;
      updateCoachComment();
    },
  };
}
