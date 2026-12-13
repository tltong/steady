import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { datesOfWeek, isPlanMonday, planCalendar } from "../public/features/programme/domain/diet-calendar.js";
import { dietTimeline } from "../public/features/programme/domain/timeline.js";
import { readTrainerLevels } from "../public/features/programme/domain/trainer-model.js";
import { accountEmail, validateCredentials } from "../public/features/account/domain/account.js";
import { messageFor, withCoachTeamPhoto } from "../public/features/coach_messages/domain/message.js";

test("a six-day diet check-in clears the 80% threshold and advances next Monday", () => {
  const week = "2026-11-30";
  const water = { code: "water", text: "Have water with meals." };
  const fibre = { code: "fibre", text: "Include a fibre-rich food." };
  const definitions = () => ({ ids: [1, 2], levels: [[water], [fibre]] });
  const records = datesOfWeek(week).slice(0, 6)
    .map(date => ({ date, checkedRules: { water: true }, completed: true }));

  assert.deepEqual(dietTimeline(week, "2026-12-07", records, definitions, [], [])
    .map(frame => [frame.level, frame.rules.length, frame.weeklyProgress.completed]), [[1, 1, 6], [2, 2, 0]]);
});

test("the plan calendar rolls over on Monday in Malaysia", () => {
  assert.equal(planCalendar(new Date("2026-12-06T15:59:59Z")).monday, "2026-11-30");
  assert.equal(planCalendar(new Date("2026-12-06T16:00:00Z")).monday, "2026-12-07");
});

test("members can start this Monday through the end of Monday in Malaysia", () => {
  const sunday = planCalendar(new Date("2026-12-06T15:59:59Z"));
  const monday = planCalendar(new Date("2026-12-06T16:00:00Z"));
  const mondayNight = planCalendar(new Date("2026-12-07T15:59:59Z"));
  const tuesday = planCalendar(new Date("2026-12-07T16:00:00Z"));
  assert.equal(sunday.firstStartMonday, "2026-12-07");
  assert.equal(monday.firstStartMonday, "2026-12-07");
  assert.equal(mondayNight.firstStartMonday, "2026-12-07");
  assert.equal(tuesday.firstStartMonday, "2026-12-14");
  assert.equal(isPlanMonday("2026-12-07", monday.firstStartMonday), true);
  assert.equal(isPlanMonday("2026-12-07", tuesday.firstStartMonday), false);
  assert.equal(isPlanMonday("2026-12-08", tuesday.firstStartMonday), false);
  assert.equal(isPlanMonday("2026-12-14", tuesday.firstStartMonday), true);
  assert.equal(monday.firstMonday, "2026-12-14");
});

test("custom workouts keep their common fields and need no category-specific measures", () => {
  const level = { id: crypto.randomUUID(), steps: 0, stepDays: 6, walkMinutes: 0, walkTarget: 80 };
  const workout = {
    id: crypto.randomUUID(), name: "Mobility circuit", category: "custom", times: 3,
    link: "https://example.com/mobility", instructions: "Follow the sequence in the photo.", photos: [crypto.randomUUID()],
  };
  const read = entry => readTrainerLevels("exercise", [{ ...level, workouts: [entry] }]);
  const saved = read(workout)[0].workouts[0];
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), workout);
  assert.deepEqual(read({ ...workout, minutes: 15, reps: 10, sets: 2 })[0].workouts[0], saved);
  assert.equal(read({ ...workout, category: "unknown" }), null);
  assert.equal(read({ ...workout, times: 0 }), null);
  assert.equal(read({ ...workout, category: "cardio" }), null);
  assert.equal(read({ ...workout, category: "strength" }), null);
  assert.equal(read({ ...workout, category: "cardio", minutes: 15 })[0].workouts[0].minutes, 15);
  assert.equal(read({ ...workout, category: "strength", reps: 10, sets: 2 })[0].workouts[0].sets, 2);
  assert.equal(read({ ...workout, category: undefined, minutes: 15 })[0].workouts[0].minutes, 15);
});

test("username credentials use an internal Firebase identifier and allow first-admin signup", () => {
  assert.equal(accountEmail("steady-user"), "steady-user@accounts.steady-da7ef.web.app");
  assert.doesNotThrow(() => validateCredentials("steady-user", "382461", true));
  assert.throws(() => validateCredentials("steady-user", "123456", true), /less predictable/);
  assert.doesNotThrow(() => validateCredentials("tltong2", "382461", true));
});

test("all 50 coach rotation photos are present and referenced once", async () => {
  const folder = new URL("../public/assets/coach-moments/", import.meta.url);
  const content = JSON.parse(await readFile(new URL("../public/features/coach_messages/config/content.json", import.meta.url)));
  const expected = Object.values(content.photos)
    .flatMap(team => Object.values(team).flatMap(track => Object.values(track).flat()))
    .map(path => path.split("/").at(-1));
  assert.equal(expected.length, 50);
  assert.equal(new Set(expected).size, expected.length);
  assert.deepEqual((await readdir(folder)).sort(), expected.sort());
});

test("welcome and celebration photos match the chosen coaches", () => {
  const day = "2026-12-05";
  for (const [team, originalFilename] of [["oppa", "noona"], ["noona", "oppa"]]) {
    const diet = messageFor(team, "diet", "welcome", day, "member");
    const exercise = messageFor(team, "exercise", "welcome", day, "member");
    assert.notEqual(diet.quote, exercise.quote);
    for (const role of ["diet", "exercise"]) {
      const welcome = messageFor(team, role, "welcome", day, "member");
      const celebration = messageFor(team, role, role, day, "member");
      assert.equal(welcome.team, team);
      assert.ok(welcome.photo.startsWith(`/assets/coach-moments/${originalFilename}-${role}-morning-`));
      assert.ok(celebration.photo.startsWith(`/assets/coach-moments/${originalFilename}-${role}-endearing-`));
    }
  }
});

test("a saved welcome message keeps its quote and shows the correct team photo", () => {
  const day = "2026-12-05";
  const current = messageFor("noona", "diet", "welcome", day, "member");
  const saved = { ...current, photo: "/assets/coach-moments/noona-diet-morning-1.webp", quote: "Saved morning greeting" };
  assert.deepEqual(withCoachTeamPhoto(saved, day, "member"), { ...saved, photo: current.photo });
  assert.deepEqual(withCoachTeamPhoto(current, day, "member"), current);
  const milestone = { ...current, kind: "level-up", photo: "/assets/noona-diet-cleared-1.webp" };
  assert.equal(withCoachTeamPhoto(milestone, day, "member"), milestone);
});

test("coach profile isolates a failed download and a stalled file record", async () => {
  const { readProfileFiles } = await import("../public/features/coach_media/application/profile_files.js");
  const pending = () => new Promise(() => {});
  const { files, jobs } = await readProfileFiles(["photo", "cv", "reference", "pose", "ready"], {
    read: slot => slot === "pose" ? pending() : slot === "ready" ? undefined : { path: slot },
    download: path => {
      if (path === "cv") throw Object.assign(new Error("Not found"), { code: "storage/object-not-found" });
      if (path === "reference") return pending();
      return "blob:photo";
    },
    generations: pending,
  }, { read: 25, download: 25 });
  assert.deepEqual(files.photo, { exists: true, url: "blob:photo" });
  assert.deepEqual(files.cv, { exists: true, url: null, failed: true, reason: "missing" });
  assert.deepEqual(files.reference, { exists: true, url: null, failed: true, reason: "timeout" });
  assert.deepEqual(files.pose, { exists: null, url: null, failed: true });
  assert.deepEqual(files.ready, { exists: false, url: null });
  assert.equal(jobs, null);
});
