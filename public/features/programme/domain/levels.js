import { exerciseGoals, oppaWorkoutsWithoutSquatSessions, usesAssignedWorkouts } from "./exercise-goals.js";

const defaultDietLevels = { ids: [1, 2, 3, 4], levels: [[], [], [], []] };
const defaultExerciseLevels = { ids: exerciseGoals.map((_, index) => index + 1), levels: exerciseGoals };
const refreshedStepDays = new Map([[1, 5], [2, 5], [3, 5], [4, 6]]);

export function levelsFor(settings, track) {
  const history = settings.filter(row => row.track === track);
  const defaults = track === "diet" ? defaultDietLevels : defaultExerciseLevels;
  return week => {
    const definition = history.find(row => row.week <= week)?.definition ?? defaults;
    if (track === "diet" || week < "2026-11-23") return definition;
    return {
      ...definition,
      levels: definition.levels.map((goal, index) => {
        const stepDays = week === "2026-11-23" && goal.stepTarget === undefined
          ? goal.stepDays ?? refreshedStepDays.get(definition.ids[index]) : goal.stepDays;
        return usesAssignedWorkouts(goal)
          ? { ...goal, stepDays, workouts: oppaWorkoutsWithoutSquatSessions(goal.workouts) }
          : { steps: goal.steps, stepDays, stepTarget: goal.stepTarget,
            workoutMinutes: goal.workoutMinutes, workouts: goal.workouts, walkMinutes: 0 };
      }),
    };
  };
}
