import { el, btn, saveButton, label, field } from "/utils/ui/controls/controls.js";

import { workoutCategories, workoutDetails } from "/utils/ui/progress/progress.js?v=custom-workouts-1";

const makeId = () => crypto.randomUUID();

export function freshLevel(track, stepDays = 6) {
  return track === "diet" ? { id: makeId(), threshold: 80, rules: [] } :
    { id: makeId(), steps: 0, stepDays, walkMinutes: 0, walkTarget: 80, workouts: [] };
}

export function planEditor(track, initial, opts) {
  const { run, showError, message, openPhoto, uploadPhoto } = opts;
  const levels = structuredClone(initial);
  const form = el("form", undefined, "level-editor trainer-editor");
  const blocks = el("div", undefined, "trainer-levels");
  const isDiet = track === "diet";
  const isLibrary = opts.startingLevel === undefined;
  let startingLevel = opts.startingLevel ?? "";
  let uploadingPhotos = false;
  const submit = saveButton(opts.saveLabel ?? (isLibrary ? "Save plan" : "Apply plan"));
  const starting = el("select");
  const announcement = el("p", undefined, "visually-hidden");
  announcement.setAttribute("role", "status");
  starting.addEventListener("change", () => { startingLevel = starting.value; });
  function showStartingLevel() {
    if (isLibrary) return;
    starting.replaceChildren(new Option(opts.canContinue ? "Continue from the current level" : "Choose a starting level", ""));
    levels.forEach((level, i) => starting.add(new Option("Level " + (i + 1), level.id)));
    starting.value = levels.some(level => level.id === startingLevel) ? startingLevel : "";
    starting.required = !opts.canContinue;
  }

  function moveRule(source, index, destination, at) {
    if (source !== destination && destination.rules.length >= 20) {
      showError("A level can have up to 20 rules.");
      return;
    }
    const [rule] = source.rules.splice(index, 1);
    if (source === destination && index < at) at -= 1;
    destination.rules.splice(at, 0, rule);
    draw();
    blocks.querySelector(`[data-rule="${rule.code}"] textarea`)?.focus();
    announcement.textContent = `Moved rule to Level ${levels.indexOf(destination) + 1}.`;
  }

  function ruleRow(level, i, rule) {
    const row = el("div", undefined, "trainer-rule");
    row.dataset.rule = rule.code;
    const text = el("textarea");
    Object.assign(text, { rows: 2, maxLength: 180, required: true, value: rule.text });
    text.addEventListener("input", () => { rule.text = text.value; });
    const controls = el("div", undefined, "trainer-row-actions");
    if (i > 0) controls.append(btn("Move up", () => moveRule(level, i, level, i - 1)));
    if (i < level.rules.length - 1) controls.append(btn("Move down", () => moveRule(level, i, level, i + 2)));
    if (levels.length > 1) {
      const destination = el("select");
      destination.setAttribute("aria-label", `Move rule ${i + 1} to a different level`);
      destination.append(new Option("Move to level…", ""));
      levels.forEach((other, index) => { if (other !== level) destination.add(new Option("Level " + (index + 1), other.id)); });
      destination.addEventListener("change", () => {
        const target = levels.find(other => other.id === destination.value);
        if (target) moveRule(level, i, target, target.rules.length);
      });
      controls.append(destination);
    }
    controls.append(btn("Remove rule", () => { level.rules.splice(i, 1); draw(); }));
    row.append(label(`Rule ${i + 1}`, text), controls);
    return row;
  }

  function number(labelText, obj, key, min, max, optional = false) {
    const input = field(optional && !obj[key] ? "" : obj[key] ?? "", {
      type: "number", min: String(min), max: String(max), step: "1", required: !optional,
    });
    input.addEventListener("input", () => { obj[key] = input.valueAsNumber || 0; });
    return label(labelText, input);
  }

  function workoutPhotos(workout) {
    const section = el("div", undefined, "workout-photo-editor");
    const photos = workout.photos ?? [];
    const gallery = el("div", undefined, "workout-photos");
    for (const [index, id] of photos.entries()) {
      const entry = el("div");
      const image = el("img");
      openPhoto(id).then(url => { if (url) image.src = url; });
      image.alt = `Exercise photo ${index + 1}`;
      image.loading = "lazy";
      entry.append(image, btn(`Remove photo ${index + 1}`, () => {
        workout.photos = photos.filter(photo => photo !== id);
        draw();
      }));
      gallery.append(entry);
    }
    section.append(el("p", `Exercise photos · ${photos.length}/4${opts.completeWorkout ? " (at least one required)" : ""}`), gallery);
    if (photos.length === 4) return section;

    const picker = field("", { type: "file", accept: "image/jpeg,image/png,image/webp", multiple: true });
    const status = el("p", "", "trainer-hint");
    status.setAttribute("role", "status");
    status.hidden = true;
    picker.addEventListener("change", () => {
      const files = [...picker.files];
      if (submit.disabled) {
        picker.value = "";
        return;
      }
      if (uploadingPhotos || !files.length) return;
      if (files.length > 4 - photos.length) {
        picker.value = "";
        showError("You can attach up to four photos per workout.");
        return;
      }
      if (files.some(file => file.size > 5 * 1024 * 1024)) {
        picker.value = "";
        showError("Each exercise photo must be 5 MB or smaller.");
        return;
      }
      run("", async () => {
        uploadingPhotos = true;
        const controls = [...form.querySelectorAll("button:enabled, input:enabled, select:enabled, textarea:enabled")];
        controls.forEach(control => { control.disabled = true; });
        status.hidden = false;
        try {
          for (const [index, file] of files.entries()) {
            status.textContent = `Uploading photo ${index + 1} of ${files.length}…`;
            const { id } = await uploadPhoto(file);
            (workout.photos ??= []).push(id);
          }
          message("Photos attached to the draft.");
        } finally {
          controls.forEach(control => { control.disabled = false; });
          uploadingPhotos = false;
          draw();
        }
      });
    });
    section.append(label("Add exercise photos", picker), status);
    return section;
  }

  function workoutFields(level, index, workout) {
    const card = el("fieldset", undefined, "trainer-workout-editor");
    card.append(el("legend", `Workout ${index + 1}`));
    const name = field(workout.name, { required: true, maxLength: 100 });
    name.addEventListener("input", () => { workout.name = name.value; });
    const url = field(workout.link, { type: "url", maxLength: 2000, placeholder: "https://…", required: Boolean(opts.completeWorkout) });
    url.addEventListener("input", () => { workout.link = url.value; });
    const instructions = el("textarea");
    Object.assign(instructions, { rows: 3, maxLength: 2000, value: workout.instructions, required: Boolean(opts.completeWorkout) });
    instructions.addEventListener("input", () => { workout.instructions = instructions.value; });
    const category = el("select");
    category.required = true;
    category.add(new Option("Choose a category", ""));
    for (const [value, name] of Object.entries(workoutCategories)) category.add(new Option(name, value));
    category.value = workout.category ?? "";
    const fieldsGroup = el("fieldset", undefined, "trainer-workout-details");
    const grid = el("div", undefined, "level-goals");
    const sessions = number("Sessions per week", workout, "times", 1, opts.maxWorkoutSessions ?? Math.max(30, workout.times));
    const previousDetails = el("p", "", "trainer-hint");
    function showMeasures() {
      const details = workoutDetails(workout);
      fieldsGroup.hidden = fieldsGroup.disabled = !category.value;
      previousDetails.hidden = Boolean(category.value) || !details.length;
      previousDetails.textContent = details.length ? "Saved details · " + details.join(" · ") : "";
      const fields = [];
      if (category.value === "cardio") fields.push(number("Minutes per session", workout, "minutes", 1, 1440));
      if (category.value === "strength") fields.push(number("Reps per set", workout, "reps", 1, 10000),
        number("Sets per session", workout, "sets", 1, 10000));
      grid.replaceChildren(...fields, sessions);
    }
    category.addEventListener("change", () => {
      workout.category = category.value || undefined;
      showMeasures();
    });
    showMeasures();
    const optional = opts.completeWorkout ? "" : " (optional)";
    fieldsGroup.append(label("Workout name", name), grid, label("Workout link" + optional, url),
      label("Instructions" + optional, instructions), workoutPhotos(workout));
    card.append(label("Workout category", category), previousDetails, fieldsGroup,
      btn("Remove workout", () => { level.workouts.splice(index, 1); draw(); }));
    return card;
  }

  function draw() {
    blocks.replaceChildren(...levels.map((level, index) => {
      const group = el("fieldset", undefined, "diet-panel trainer-level");
      group.append(el("legend", "Level " + (index + 1)));
      if (isDiet) {
        if (!opts.fixedDietTarget) group.append(number("Weekly pass target (%)", level, "threshold", 1, 100));
        group.append(...level.rules.map((rule, i) => ruleRow(level, i, rule)));
        if (level.rules.length < 20) group.append(btn("Add rule", () => {
          const code = makeId();
          level.rules.push({ code, text: "" });
          draw();
          blocks.querySelector(`[data-rule="${code}"] textarea`)?.focus();
        }));
      } else {
        const daily = el("section", undefined, "trainer-exercise-section");
        level.stepDays ??= Math.ceil(7 * (level.stepTarget ?? 80) / 100);
        const steps = number("Steps per day (optional)", level, "steps", 1, 100000, true);
        const goalDays = number("Days per week to meet step goal", level, "stepDays", 1, 7);
        const goalDaysInput = goalDays.querySelector("input");
        goalDaysInput.disabled = !level.steps;
        steps.addEventListener("input", () => {
          if (!level.steps && !goalDaysInput.validity.valid) {
            level.stepDays = opts.fixedLevels ? 7 : 6;
            goalDaysInput.value = String(level.stepDays);
          }
          goalDaysInput.disabled = !level.steps;
        });
        daily.append(el("h3", isLibrary ? "Daily steps" : "Daily activity"), steps, goalDays);
        if (!isLibrary) daily.append(number("Minutes after each meal (optional)", level, "walkMinutes", 1, 1440, true),
          number("Walk goal days (%)", level, "walkTarget", 1, 100));
        const workouts = el("section", undefined, "trainer-exercise-section");
        workouts.append(el("h3", "Workouts"), ...level.workouts.map((workout, i) => workoutFields(level, i, workout)));
        if (level.workouts.length < 16) workouts.append(btn("Add workout", () => {
          level.workouts.push({ id: makeId(), name: "", times: 1, link: "", instructions: "" });
          draw();
        }));
        group.append(daily, workouts);
      }
      const actions = el("div", undefined, "trainer-row-actions");
      if (levels.length < 20 && (!opts.fixedLevels || index < levels.length - 1)) actions.append(btn("Insert level after", () => {
        const added = freshLevel(track, opts.fixedLevels ? 7 : 6);
        if (opts.fixedLevels) {
          const used = new Set(levels.map(level => level.id));
          added.id = Array.from({ length: 20 }, (_, i) => String(i + 1)).find(id => !used.has(id));
        }
        levels.splice(index + 1, 0, added);
        draw();
      }));
      if (levels.length > 1 && !opts.fixedLevels?.has(level.id)) actions.append(btn(opts.fixedLevels ? "Cancel insertion" : "Remove level", () => {
        levels.splice(index, 1);
        draw();
      }));
      group.append(actions);
      return group;
    }));
    showStartingLevel();
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    if (uploadingPhotos) return;
    run("Saving plan…", async () => {
      if (opts.completeWorkout) {
        for (const [index, level] of levels.entries()) {
          if (!level.steps && !level.workouts.length) throw new Error(`Add a step goal or workout to Level ${index + 1}.`);
          const workout = level.workouts.findIndex(entry => !entry.photos?.length);
          if (workout >= 0) throw new Error(`Add at least one photo to Level ${index + 1}, workout ${workout + 1}.`);
        }
      }
      await opts.save(levels, starting.value);
    }, submit);
  });
  form.append(blocks, announcement);
  if (!isLibrary) form.append(label("Starting level", starting));
  form.append(submit);
  draw();
  return { form, use(levelsToUse, startAt) {
    if (uploadingPhotos || submit.disabled) throw new Error("Wait for the current action to finish.");
    levels.splice(0, levels.length, ...structuredClone(levelsToUse));
    if (startAt !== undefined) startingLevel = startAt;
    draw();
  } };
}
